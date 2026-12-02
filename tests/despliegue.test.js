const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const path = require('path');
const { execFileSync } = require('child_process');
const crearAlmacenamientoArchivos = require('../server/infrastructure/almacenamientoArchivos');
const { crearLogger } = require('../server/infrastructure/logger');
const crearServicioMonitoreo = require('../server/services/monitoreoService');

function poolEnMemoria() {
  const filas = new Map();
  return {
    filas,
    async execute(sql, [nombre, contenido]) {
      if (sql.startsWith('INSERT')) filas.set(nombre, contenido);
      else if (sql.startsWith('SELECT')) return [filas.has(nombre) ? [{ contenido: filas.get(nombre) }] : []];
      else if (sql.startsWith('DELETE')) filas.delete(nombre);
      return [{}];
    }
  };
}

test('en AWS las imágenes se guardan cifradas en la tabla archivos de MySQL', async () => {
  const pool = poolEnMemoria();
  const clave = crypto.randomBytes(32);
  const almacen = crearAlmacenamientoArchivos(null, clave, { modo: 'bd', pool });
  const original = Buffer.from('imagen del DNI de prueba');
  const nombre = await almacen.guardar(original, 'png');
  assert.match(nombre, /^[0-9a-f]{32}\.png\.enc$/);
  const guardado = pool.filas.get(nombre);
  assert.equal(guardado.subarray(0, 4).toString(), 'UNP1');
  assert.equal(guardado.includes(original), false);
  assert.deepEqual(await almacen.leer(nombre), original);
  await almacen.eliminar(nombre);
  await assert.rejects(almacen.leer(nombre), { code: 'ENOENT' });
  const otraClave = crearAlmacenamientoArchivos(null, crypto.randomBytes(32), { modo: 'bd', pool });
  const nombre2 = await almacen.guardar(original, 'jpg');
  await assert.rejects(otraClave.leer(nombre2));
  assert.throws(() => crearAlmacenamientoArchivos(null, clave, { modo: 'bd' }), /conexión a MySQL/);
});

test('el logger guarda contadores y los últimos eventos para el panel de monitoreo', () => {
  const log = crearLogger({ archivo: false, consola: false, capacidad: 3 });
  log.info('SOLICITUD', { tipo: 'solicitud', estado: 200, ms: 10 });
  log.warn('SOLICITUD_RECHAZADA', { tipo: 'solicitud', estado: 401, ms: 4 });
  log.error('ERROR_SERVIDOR', { tipo: 'solicitud', estado: 500, ms: 40 });
  log.info('SESION_INICIO', { tipo: 'operacion' });
  const r = log.resumen();
  assert.deepEqual(r.eventosPorNivel, { DEBUG: 0, INFO: 2, WARN: 1, ERROR: 1 });
  assert.equal(r.solicitudes.total, 3);
  assert.equal(r.solicitudes.errores5xx, 1);
  assert.equal(r.solicitudes.rechazadas4xx, 1);
  assert.equal(r.solicitudes.maximoMs, 40);
  assert.equal(r.solicitudes.p95Ms, 40);
  const recientes = log.recientes({ limite: 10 });
  assert.equal(recientes.length, 3);
  assert.equal(recientes[0].mensaje, 'SESION_INICIO');
  assert.deepEqual(log.recientes({ nivel: 'error' }).map((e) => e.mensaje), ['ERROR_SERVIDOR']);
});

test('con LOG_FORMATO=json la consola recibe una línea JSON por evento (CloudWatch Logs)', (context) => {
  const lineas = [];
  context.mock.method(console, 'log', (l) => lineas.push(l));
  const log = crearLogger({ archivo: false, consola: true, formato: 'json', reloj: () => new Date('2027-03-21T14:00:00Z') });
  log.info('SISTEMA_INICIO', { tipo: 'sistema', version: '1.1.0' });
  assert.equal(lineas.length, 1);
  assert.deepEqual(JSON.parse(lineas[0]), {
    fecha: '2027-03-21T14:00:00.000Z', nivel: 'INFO', mensaje: 'SISTEMA_INICIO', tipo: 'sistema', version: '1.1.0'
  });
});

test('el servicio de monitoreo junta salud, resumen y eventos filtrados', async () => {
  const log = crearLogger({ archivo: false, consola: false });
  log.info('SISTEMA_INICIO', { tipo: 'sistema' });
  log.warn('LIMITE_EXCEDIDO', { tipo: 'solicitud', estado: 429, ms: 1 });
  const monitoreo = crearServicioMonitoreo({
    saludService: { estado: async () => ({ estado: 'ok', bd: { estado: 'ok', ms: 2 } }) },
    log,
    entorno: { version: '1.1.0', almacenamiento: 'bd', https: true }
  });
  const m = await monitoreo.estado({ nivel: 'warn', limite: 999 });
  assert.equal(m.salud.estado, 'ok');
  assert.equal(m.entorno.almacenamiento, 'bd');
  assert.ok(m.entorno.node.startsWith('v'));
  assert.deepEqual(m.eventos.map((e) => e.mensaje), ['LIMITE_EXCEDIDO']);
  assert.equal((await monitoreo.estado({ nivel: 'cualquiera' })).eventos.length, 2);
});

test('la configuración acepta las variables RDS_* de Elastic Beanstalk y el indicador HTTPS', () => {
  const salida = execFileSync(process.execPath, ['-e', `
    const c = require(${JSON.stringify(path.join(__dirname, '..', 'server', 'config.js'))});
    console.log(JSON.stringify({ db: c.DB, https: c.HTTPS, almacenamiento: c.ALMACENAMIENTO, demo: c.USUARIOS_DEMO, formato: c.LOG_FORMATO }));
  `], {
    env: {
      PATH: process.env.PATH, NODE_PATH: process.env.NODE_PATH || '', NODE_ENV: 'production',
      // Vacías a propósito: así un .env local no reemplaza a las variables RDS_* de la prueba.
      DB_HOST: '', DB_PORT: '', DB_USER: '', DB_PASSWORD: '', DB_NAME: '', LOG_FORMATO: '', USUARIOS_DEMO: '',
      RDS_HOSTNAME: 'portalunp.abc123.us-east-1.rds.amazonaws.com', RDS_PORT: '3306', RDS_USERNAME: 'portalunp_admin',
      RDS_PASSWORD: 'x', RDS_DB_NAME: 'ebdb', DB_SSL: 'si', ALMACENAMIENTO: 'bd', HTTPS: 'no'
    },
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8'
  });
  const c = JSON.parse(salida.trim().split('\n').pop());
  assert.equal(c.db.host, 'portalunp.abc123.us-east-1.rds.amazonaws.com');
  assert.equal(c.db.user, 'portalunp_admin');
  assert.equal(c.db.database, 'ebdb');
  assert.equal(c.db.ssl, true);
  assert.equal(c.https, false);
  assert.equal(c.almacenamiento, 'bd');
  assert.equal(c.demo, false);
  assert.equal(c.formato, 'json');
});
