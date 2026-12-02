const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const path = require('path');
const { execFileSync } = require('child_process');
const crearAlmacenamientoArchivos = require('../server/infrastructure/almacenamientoArchivos');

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
