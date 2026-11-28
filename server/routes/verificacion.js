const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const limiters = require('../middleware/limiters');

function crearRutasVerificacion(controlador) {
  const router = express.Router();
  router.get('/verificar', limiters.verificacion, asyncHandler(controlador.verificar));
  return router;
}

module.exports = crearRutasVerificacion;
