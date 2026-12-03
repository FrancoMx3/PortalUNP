// Ensayo local con dos esquemas nuevos y datos ficticios. Requiere MySQL y sus clientes.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const sufijo = crypto.randomBytes(8).toString('hex');
const origen = 'portalunp_ensayo_' + sufijo;
const destino = 'portalunp_rec_' + sufijo;
Object.assign(process.env, { DB_NAME: origen, ALMACENAMIENTO: 'bd', DB_SSL: 'no', HTTPS: 'no',
  RESPALDO_ORIGEN: 'local', RESPALDO_CLIENTE: 'mysql',
  ARCHIVOS_CLAVE: crypto.randomBytes(32).toString('hex'), RESPALDO_CLAVE: crypto.randomBytes(32).toString('hex'),
  JWT_SECRET: crypto.randomBytes(32).toString('hex'), RESPALDO_CRON: '*/2 * * * * *' });
const { DB, ARCHIVOS_CLAVE } = require('../server/config');
const { restaurar } = require('./respaldo');
const { inicializarBaseDatos } = require('../server/db/inicializar');
const crearAlmacen = require('../server/infrastructure/almacenamientoArchivos');

async function primerRespaldo() {
  const proc = spawn(process.execPath, [path.join(__dirname, 'respaldo.js'), 'cron'],
    { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const fin = once(proc, 'close');
  const salida = createInterface({ input: proc.stdout });
  const timer = setTimeout(() => proc.kill(), 60000);
  try {
    for await (const linea of salida) {
      const evento = JSON.parse(linea);
      if (evento.nivel === 'ERROR') throw new Error(evento.mensaje);
      if (evento.evento === 'RESPALDO_OK') return evento.nombre;
    }
    throw new Error('El programador terminó sin un respaldo completo.');
  } finally {
    clearTimeout(timer);
    salida.close();
    proc.kill();
    await fin;
  }
}

async function ensayo() {
  if (!['127.0.0.1', 'localhost', '::1'].includes(DB.host)) throw new Error('El ensayo requiere MySQL en este equipo.');
  process.env.RESPALDO_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'portalunp-ensayo-'));
  process.env.LOG_DIR = path.join(process.env.RESPALDO_DIR, 'logs');
  const conn = await mysql.createConnection({ host: DB.host, port: DB.port, user: DB.user, password: DB.password });
  let servidor, pool, creado = false, recuperado = false;
  try {
    await conn.query('CREATE DATABASE ??', [origen]);
    creado = true;
    await inicializarBaseDatos();
    await conn.query('USE ??', [origen]);
    await conn.query("ALTER TABLE usuarios MODIFY rol ENUM('DIRECTOR','VERIFICADOR','TESORERIA','MESA_AYUDA') NOT NULL");
    await inicializarBaseDatos();
    const password = crypto.randomBytes(18).toString('hex');
    const email = 'institucion@unp.edu.pe';
    await conn.execute("INSERT INTO usuarios(nombres,apellidos,email,password_hash,rol,cargo) VALUES('Consulta','Prueba',?,?,'INSTITUCION','Consulta')",
      [email, await bcrypt.hash(password, 10)]);
    await conn.query("INSERT INTO postulantes(nombres,apellidos,email_personal,email,escuela_id,registro_completo,creado_en) VALUES " +
      "('Caso','Uno','uno@example.invalid','uno@alumnos.unp.edu.pe',101,1,'2026-02-01 23:59:59'),('Caso','Dos','dos@example.invalid','dos@alumnos.unp.edu.pe',102,1,'2026-02-02 00:00:00')");
    await conn.query("INSERT INTO pagos(postulante_id,referencia,monto,estado) VALUES(1,'ENSAYO1',400,'Validado')");
    const archivo = Buffer.from('Documento ficticio para el ensayo de recuperación.');
    const almacen = crearAlmacen('', ARCHIVOS_CLAVE, { modo: 'bd', pool: conn });
    const nombre = await almacen.guardar(archivo, 'png');
    const servicios = require('../server/container').crearServicios();
    const app = require('../server/app')({ ...servicios,
      consultarIdentidad: async dni => ({ dni, nombres: 'ANA MARÍA', apellidos: 'PÉREZ RÍOS', origen: 'decolecta.com' })
    });
    pool = require('../server/container').pool;
    servidor = app.listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    const url = 'http://127.0.0.1:' + servidor.address().port + '/api/admin';
    const login = await fetch(url + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const consulta = (ruta) => fetch(url + ruta, { headers: { cookie } });
    const reporte = await (await consulta('/reportes?desde=2026-02-01&hasta=2026-02-01')).json();
    assert.equal(reporte.resumen.registrados, 1);
    assert.equal(reporte.resumen.pagos, 1);
    assert.equal(reporte.resumen.recaudado, undefined);
    assert.equal(reporte.porArea.reduce((s, r) => s + Number(r.postulantes), 0), 1);
    assert.equal(reporte.porEscuela.reduce((s, r) => s + Number(r.postulantes), 0), 1);
    assert.equal((await (await consulta('/reportes')).json()).resumen.registrados, 2);
    for (const ruta of ['/postulantes', '/reportes/postulantes.csv', '/auditoria', '/monitoreo']) {
      assert.equal((await consulta(ruta)).status, 403);
    }
    const dao = require('../server/dao/adminDAO')(conn);
    const csv = await dao.exportarPostulantes({ desde: '2026-02-02' });
    assert.deepEqual(csv.map((r) => r.nombres + r.apellidos), ['CasoDos']);
    console.log('PASS | Migración, sesión institucional, permisos y fechas inclusivas en reportes y CSV.');

    const base = process.env.RESPALDO_DIR;
    const antiguo = 'portalunp-2020-01-01T02-00-00-000Z-000000000000';
    await fs.mkdir(path.join(base, antiguo));
    const respaldo = await primerRespaldo();
    assert.ok(!(await fs.readdir(base)).includes(antiguo));
    const resultado = await restaurar(respaldo, destino);
    recuperado = true;
    assert.equal(resultado.tablas, 14);
    await assert.rejects(restaurar(respaldo, destino), { code: 'ER_DB_CREATE_EXISTS' });
    await conn.query('USE ??', [destino]);
    const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM postulantes');
    const [[{ monto }]] = await conn.query('SELECT monto FROM pagos');
    assert.equal(n, 2);
    assert.equal(Number(monto), 400);
    assert.deepEqual(await almacen.leer(nombre), archivo);
    const contenido = path.join(base, respaldo, 'datos.enc');
    const bytes = await fs.readFile(contenido);
    bytes[0] ^= 1;
    await fs.writeFile(contenido, bytes);
    await assert.rejects(restaurar(respaldo, destino + '_alterado'), /authenticat/i);
    const [esquemas] = await conn.execute('SELECT schema_name FROM information_schema.schemata WHERE schema_name = ?', [destino + '_alterado']);
    assert.equal(esquemas.length, 0);
    console.log('PASS | Cron automático, retención, 14 tablas, 2 postulantes, pago de S/ 400 y documento descifrado idéntico.');
    await conn.query('USE ??', [origen]);
    await require('./verificar-documentos')(url.replace(/\/admin$/, ''), conn, cookie, password);
    console.log('PASS | Restauración sin sobrescritura y rechazo de un respaldo alterado antes de crear el esquema.');
  } finally {
    if (servidor) await new Promise((resolve) => servidor.close(resolve));
    if (pool) await pool.end();
    if (recuperado) await conn.query('DROP DATABASE ??', [destino]);
    if (creado) await conn.query('DROP DATABASE ??', [origen]);
    await conn.end();
    await fs.rm(process.env.RESPALDO_DIR, { recursive: true, force: true });
  }
}

ensayo().catch((error) => { console.error(error.message); process.exitCode = 1; });
