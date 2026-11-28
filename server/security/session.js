const jwt = require('jsonwebtoken');
const { JWT_SECRET, IS_PROD } = require('../config');

const COOKIE = { httpOnly: true, sameSite: 'lax', secure: IS_PROD };
const DURACION = {
  sesion: { cookie: 'token', expira: '2h', ms: 2 * 60 * 60 * 1000 },
  registro: { cookie: 'registro', expira: '1d', ms: 24 * 60 * 60 * 1000 },
  personal: { cookie: 'personal', expira: '8h', ms: 8 * 60 * 60 * 1000 }
};

function emitir(res, tipo, id, version = 0) {
  const { cookie, expira, ms } = DURACION[tipo];
  const token = jwt.sign({ id, typ: tipo, sv: version }, JWT_SECRET, { expiresIn: expira });
  res.cookie(cookie, token, { ...COOKIE, maxAge: ms });
}

function iniciarSesion(res, id, version) {
  emitir(res, 'sesion', id, version);
}

function iniciarRegistro(res, id) {
  emitir(res, 'registro', id, 0);
}

function iniciarSesionPersonal(res, id, version) {
  emitir(res, 'personal', id, version);
}

function leerToken(token, tipo) {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.typ !== tipo) return null;
    return { id: payload.id, version: Number(payload.sv) || 0 };
  } catch {
    return null;
  }
}

function leer(token, tipo) {
  const datos = leerToken(token, tipo);
  return datos ? datos.id : null;
}

function cerrarCookies(res, ...tipos) {
  for (const tipo of tipos) res.clearCookie(DURACION[tipo].cookie, COOKIE);
}

module.exports = {
  COOKIE,
  DURACION,
  iniciarSesion,
  iniciarRegistro,
  iniciarSesionPersonal,
  leerToken,
  leer,
  cerrarCookies
};
