process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-de-pruebas-con-mas-de-treinta-y-dos-caracteres';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cabecerasSeguridad } = require('../server/security/cabeceras');
const crearAlmacenamientoArchivos = require('../server/infrastructure/almacenamientoArchivos');
const { crearMiddlewareAuth } = require('../server/middleware/auth');
const { iniciarSesion, DURACION } = require('../server/security/session');
const crearControladorAutenticacion = require('../server/controllers/authController');

function respuestaFalsa() {
  const res = {
    cabeceras: {},
    cookies: {},
    estado: 200,
    cuerpo: null,
    setHeader(nombre, valor) { this.cabeceras[nombre.toLowerCase()] = valor; },
    cookie(nombre, valor) { this.cookies[nombre] = valor; },
    clearCookie(nombre) { this.cookies[nombre] = null; },
    status(codigo) { this.estado = codigo; return this; },
    json(cuerpo) { this.cuerpo = cuerpo; return this; }
  };
  return res;
}

function cookieDeSesion(id, version) {
  const res = respuestaFalsa();
  iniciarSesion(res, id, version);
  return { [DURACION.sesion.cookie]: res.cookies[DURACION.sesion.cookie] };
}

test('envía las cabeceras de seguridad en cada respuesta', () => {
  const res = respuestaFalsa();
  cabecerasSeguridad({ produccion: false })({ path: '/api/me' }, res, () => {});
  assert.match(res.cabeceras['content-security-policy'], /default-src 'self'/);
  assert.match(res.cabeceras['content-security-policy'], /frame-ancestors 'none'/);
  assert.match(res.cabeceras['content-security-policy'], /script-src 'self'(;|$)/);
  assert.equal(res.cabeceras['x-frame-options'], 'DENY');
  assert.equal(res.cabeceras['x-content-type-options'], 'nosniff');
  assert.equal(res.cabeceras['cache-control'], 'no-store');
  assert.equal(res.cabeceras['strict-transport-security'], undefined);
});

test('en producción agrega HSTS y fuerza HTTPS en los recursos', () => {
  const res = respuestaFalsa();
  cabecerasSeguridad({ produccion: true })({ path: '/' }, res, () => {});
  assert.match(res.cabeceras['strict-transport-security'], /max-age=31536000/);
  assert.match(res.cabeceras['content-security-policy'], /upgrade-insecure-requests/);
});

test('guarda las imágenes cifradas y solo las lee con la clave correcta', async () => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'unp-'));
  const clave = crypto.randomBytes(32);
  const almacenamiento = crearAlmacenamientoArchivos(carpeta, clave);
  const original = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from('DNI 12345678 de prueba')]);

  const nombre = await almacenamiento.guardar(original, 'png');
  const enDisco = fs.readFileSync(path.join(carpeta, nombre));
  assert.match(nombre, /^[0-9a-f]{32}\.png\.enc$/);
  assert.equal(enDisco.includes(Buffer.from('12345678')), false);
  assert.deepEqual(await almacenamiento.leer(nombre), original);
  assert.equal(almacenamiento.tipo(nombre), 'png');

  const otraClave = crearAlmacenamientoArchivos(carpeta, crypto.randomBytes(32));
  await assert.rejects(otraClave.leer(nombre));
  await assert.rejects(almacenamiento.leer('../.env'), /no válido/);
  fs.rmSync(carpeta, { recursive: true, force: true });
});

test('rechaza una sesión cuya versión ya fue invalidada', async () => {
  const versiones = { 5: 1 };
  const { requireAuth } = crearMiddlewareAuth({ versionPostulante: async (id) => versiones[id] ?? null });

  const vieja = respuestaFalsa();
  let siguio = false;
  await requireAuth({ cookies: cookieDeSesion(5, 0) }, vieja, () => { siguio = true; });
  assert.equal(siguio, false);
  assert.equal(vieja.estado, 401);

  const vigente = respuestaFalsa();
  const req = { cookies: cookieDeSesion(5, 1) };
  await requireAuth(req, vigente, () => { siguio = true; });
  assert.equal(siguio, true);
  assert.equal(req.userId, 5);
});

test('cerrar sesión invalida el token en el servidor', async () => {
  const cerradas = [];
  const controlador = crearControladorAutenticacion({}, { cerrarSesionPostulante: async (id) => cerradas.push(id) });
  const res = respuestaFalsa();
  await controlador.cerrarSesion({ cookies: cookieDeSesion(9, 3) }, res);
  assert.deepEqual(cerradas, [9]);
  assert.deepEqual(res.cuerpo, { ok: true });
  assert.equal(res.cookies[DURACION.sesion.cookie], null);
});
