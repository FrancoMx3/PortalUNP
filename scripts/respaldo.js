// Respaldo lógico de una instancia MySQL local con documentos en la base de datos.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const mysql = require('mysql2/promise');
const { DB, ALMACENAMIENTO } = require('../server/config');

const RETENCION_DIAS = 7;
const NOMBRE = /^portalunp-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[0-9a-f]{12}$/;

function configuracion() {
  if (!['localhost', '127.0.0.1', '::1'].includes(DB.host) || ALMACENAMIENTO !== 'bd') {
    throw new Error('Se requiere una base local y ALMACENAMIENTO=bd.');
  }
  if (!DB.user || !/^[A-Za-z0-9_]{1,64}$/.test(DB.database)) throw new Error('Revisa DB_USER y DB_NAME.');
  const clave = process.env.RESPALDO_CLAVE || '';
  if (!/^[0-9a-f]{64}$/i.test(clave)) throw new Error('RESPALDO_CLAVE debe contener una clave de 32 bytes en hexadecimal.');
  const directorio = process.env.RESPALDO_DIR;
  if (!directorio || !path.isAbsolute(directorio)) throw new Error('RESPALDO_DIR debe ser una ruta absoluta de almacenamiento privado.');
  return { clave: Buffer.from(clave, 'hex'), directorio };
}

function opcion(valor) {
  return '"' + String(valor).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r') + '"';
}

async function conCliente(accion) {
  const temporal = await fsp.mkdtemp(path.join(os.tmpdir(), 'portalunp-mysql-'));
  const archivo = path.join(temporal, 'cliente.cnf');
  try {
    await fsp.writeFile(archivo, ['[client]', 'protocol=TCP', 'host=' + opcion(DB.host),
      'port=' + DB.port, 'user=' + opcion(DB.user), 'password=' + opcion(DB.password)].join('\n'), { mode: 0o600 });
    return await accion(temporal, archivo);
  } finally {
    await fsp.rm(temporal, { recursive: true, force: true });
  }
}

function cliente(nombre, opciones, argumentos, stdio) {
  const binario = process.env.MYSQL_BIN ? path.join(process.env.MYSQL_BIN, nombre) : nombre;
  const proc = spawn(binario, ['--defaults-file=' + opciones, ...argumentos], { stdio, windowsHide: true });
  const fin = new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('close', (codigo) => codigo === 0 ? resolve() : reject(new Error(nombre + ' terminó con código ' + codigo)));
  });
  return { proc, fin };
}

async function respaldar() {
  const { directorio, clave } = configuracion();
  await fsp.mkdir(directorio, { recursive: true, mode: 0o700 });
  const nombre = 'portalunp-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(6).toString('hex');
  const parcial = await fsp.mkdtemp(path.join(directorio, '.en-curso-'));
  try {
    await conCliente(async (_, opciones) => {
      const iv = crypto.randomBytes(12);
      const cifrado = crypto.createCipheriv('aes-256-gcm', clave, iv);
      const { proc, fin } = cliente('mysqldump', opciones, ['--single-transaction', '--quick', '--hex-blob',
        '--no-tablespaces', '--set-gtid-purged=OFF', '--skip-add-drop-table', DB.database], ['ignore', 'pipe', 'inherit']);
      try {
        await Promise.all([fin, pipeline(proc.stdout, cifrado,
          fs.createWriteStream(path.join(parcial, 'datos.enc'), { flags: 'wx', mode: 0o600 }))]);
      } finally {
        if (proc.exitCode === null) proc.kill();
        await fin.catch(() => {});
      }
      await fsp.writeFile(path.join(parcial, 'formato.json'), JSON.stringify({
        version: 1, iv: iv.toString('hex'), tag: cifrado.getAuthTag().toString('hex')
      }), { mode: 0o600 });
    });
    await fsp.rename(parcial, path.join(directorio, nombre));
  } finally {
    await fsp.rm(parcial, { recursive: true, force: true });
  }
  const limite = new Date(Date.now() - RETENCION_DIAS * 86400000).toISOString().replace(/[:.]/g, '-');
  for (const entrada of await fsp.readdir(directorio, { withFileTypes: true })) {
    if (entrada.isDirectory() && NOMBRE.test(entrada.name) && entrada.name.slice(10, 34) < limite) {
      await fsp.rm(path.join(directorio, entrada.name), { recursive: true, force: true });
    }
  }
  return nombre;
}

async function restaurar(nombre, destino) {
  const { directorio, clave } = configuracion();
  if (!NOMBRE.test(nombre) || !/^portalunp_rec_[a-z0-9_]{1,45}$/.test(destino) || destino === DB.database) {
    throw new Error('Indica el identificador del respaldo y un esquema nuevo con prefijo portalunp_rec_.');
  }
  const carpeta = path.join(directorio, nombre);
  const { version, iv, tag } = JSON.parse(await fsp.readFile(path.join(carpeta, 'formato.json'), 'utf8'));
  if (version !== 1 || !/^[0-9a-f]{24}$/.test(iv) || !/^[0-9a-f]{32}$/.test(tag)) throw new Error('Formato de respaldo inválido.');
  return conCliente(async (temporal, opciones) => {
    const plano = path.join(temporal, 'restauracion.sql');
    const descifrado = crypto.createDecipheriv('aes-256-gcm', clave, Buffer.from(iv, 'hex'));
    descifrado.setAuthTag(Buffer.from(tag, 'hex'));
    await pipeline(fs.createReadStream(path.join(carpeta, 'datos.enc')), descifrado,
      fs.createWriteStream(plano, { flags: 'wx', mode: 0o600 }));
    const conn = await mysql.createConnection({ host: DB.host, port: DB.port, user: DB.user, password: DB.password });
    let creado = false;
    try {
      await conn.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [destino]);
      creado = true;
      const entrada = await fsp.open(plano, 'r');
      try {
        await cliente('mysql', opciones, ['--binary-mode', destino], [entrada.fd, 'ignore', 'inherit']).fin;
      } finally {
        await entrada.close();
      }
      const [[{ tablas }]] = await conn.execute(
        'SELECT COUNT(*) AS tablas FROM information_schema.tables WHERE table_schema = ?', [destino]);
      return { destino, tablas };
    } catch (error) {
      if (creado) await conn.query('DROP DATABASE ??', [destino]);
      throw error;
    } finally {
      await conn.end();
    }
  });
}

function registrar(evento, datos = {}, nivel = 'INFO') {
  console.log(JSON.stringify({ fecha: new Date().toISOString(), nivel, evento, ...datos }));
}

async function main() {
  const [accion, nombre, destino] = process.argv.slice(2);
  if (accion === 'crear') return registrar('RESPALDO_OK', { nombre: await respaldar() });
  if (accion === 'restaurar') return registrar('RESTAURACION_OK', await restaurar(nombre, destino));
  if (accion !== 'cron') throw new Error('Acciones disponibles: crear, cron, restaurar.');
  configuracion();
  const cron = require('node-cron');
  const horario = process.env.RESPALDO_CRON || '0 2 * * *';
  cron.schedule(horario, async () => {
    try { registrar('RESPALDO_OK', { nombre: await respaldar() }); }
    catch (error) { registrar('RESPALDO_ERROR', { mensaje: error.message }, 'ERROR'); }
  }, { timezone: 'America/Lima', noOverlap: true });
  registrar('CRON_INICIADO', { horario, zona: 'America/Lima' });
}

if (require.main === module) main().catch((error) => { registrar('OPERACION_ERROR', { mensaje: error.message }, 'ERROR'); process.exitCode = 1; });
module.exports = { respaldar, restaurar };
