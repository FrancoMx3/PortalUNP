const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { crearLogger } = require('../server/infrastructure/logger');
const registroSolicitudes = require('../server/middleware/registroSolicitudes');
const crearServicioSalud = require('../server/services/saludService');

test('el logger escribe una línea JSON por evento en el archivo del día', async () => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'logs-'));
  const log = crearLogger({ directorio: carpeta, consola: false, reloj: () => new Date(2027, 2, 21, 9, 0, 0) });
  log.info('SISTEMA_INICIO', { tipo: 'sistema', version: '1.0.0' });
  log.evento({ accion: 'SESION_INICIO', actorTipo: 'POSTULANTE', actorId: 7, ip: '127.0.0.1' });
  log.evento({ accion: 'SESION_FALLIDA', actorTipo: 'SISTEMA', detalle: 'x@unp.edu.pe' });
  log.warn('LIMITE_EXCEDIDO', { tipo: 'solicitud', estado: 429 });
  log.evento({ accion: 'PAGO_REGISTRADO', actorTipo: 'POSTULANTE', actorId: 7 });
  log.error('EXCEPCION', { tipo: 'excepcion', error: 'fallo' });
  log.cerrar();
  await new Promise((r) => setTimeout(r, 50));

  const archivo = path.join(carpeta, 'portalunp-2027-03-21.log');
  const lineas = fs.readFileSync(archivo, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lineas.length, 6);
  assert.deepEqual(lineas.map((l) => l.nivel), ['INFO', 'INFO', 'WARN', 'WARN', 'INFO', 'ERROR']);
  assert.deepEqual(lineas.map((l) => l.mensaje), ['SISTEMA_INICIO', 'SESION_INICIO', 'SESION_FALLIDA', 'LIMITE_EXCEDIDO', 'PAGO_REGISTRADO', 'EXCEPCION']);
  fs.rmSync(carpeta, { recursive: true, force: true });
});

test('el registro de solicitudes marca 4xx y 429 como advertencias sin guardar la consulta', () => {
  const registros = [];
  const log = { info: (m, d) => registros.push(['info', m, d]), warn: (m, d) => registros.push(['warn', m, d]), error: (m, d) => registros.push(['error', m, d]) };
  const middleware = registroSolicitudes(log);
  for (const estado of [200, 401, 429, 500]) {
    const res = new EventEmitter();
    res.statusCode = estado;
    middleware({ method: 'POST', originalUrl: '/api/login?email=a@b.pe', ip: '::1' }, res, () => {});
    res.emit('finish');
  }
  assert.deepEqual(registros.map((r) => [r[0], r[1]]), [
    ['info', 'SOLICITUD'], ['warn', 'SOLICITUD_RECHAZADA'], ['warn', 'LIMITE_EXCEDIDO'], ['error', 'ERROR_SERVIDOR']
  ]);
  assert.equal(registros[0][2].ruta, '/api/login');
});

test('el estado de salud informa la base de datos y la memoria', async () => {
  const ok = await crearServicioSalud({ comprobarBD: async () => {}, version: '1.0.0' }).estado();
  assert.equal(ok.estado, 'ok');
  assert.equal(ok.bd.estado, 'ok');
  assert.ok(ok.memoriaMB > 0);
  const caida = await crearServicioSalud({ comprobarBD: async () => { const e = new Error('x'); e.code = 'ECONNREFUSED'; throw e; }, version: '1.0.0' }).estado();
  assert.equal(caida.estado, 'degradado');
  assert.equal(caida.bd.detalle, 'ECONNREFUSED');
});
