const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');

function crearRutasSalud(saludService) {
  const router = express.Router();
  router.get('/salud', asyncHandler(async (req, res) => {
    const estado = await saludService.estado();
    res.status(estado.estado === 'ok' ? 200 : 503).json(estado);
  }));
  return router;
}

module.exports = crearRutasSalud;
