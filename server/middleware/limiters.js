const rateLimit = require('express-rate-limit');

const base = { standardHeaders: true, legacyHeaders: false };

const login = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' }
});

const loginPersonal = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' }
});

const registro = rateLimit({
  ...base,
  windowMs: 60 * 60 * 1000,
  limit: 60,
  message: { error: 'Demasiadas solicitudes desde esta red. Inténtalo más tarde.' }
});

const consultaIdentidad = rateLimit({
  ...base,
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: { error: 'Se alcanzó el límite temporal de consultas de identidad. Inténtalo más tarde.' }
});

const verificacion = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 120,
  message: { error: 'Demasiadas consultas. Inténtalo más tarde.' }
});

module.exports = { login, loginPersonal, registro, consultaIdentidad, verificacion };
