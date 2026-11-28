const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');

function crearRutasCatalogo(controlador) {
  const router = express.Router();
  router.get('/catalogos', asyncHandler(controlador.obtenerCatalogo));
  return router;
}

module.exports = crearRutasCatalogo;
