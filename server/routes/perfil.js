const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const limiters = require('../middleware/limiters');
const { subirDocumentosObservados } = require('../middleware/subidaArchivos');

function crearRutasPerfil(controlador, { requireAuth }) {
  const router = express.Router();
  router.get('/me', requireAuth, asyncHandler(controlador.obtenerPerfil));
  router.get('/me/foto', requireAuth, asyncHandler(controlador.obtenerFoto));
  router.put('/me/documentos', limiters.registro, requireAuth, subirDocumentosObservados,
    asyncHandler(controlador.reenviarDocumentos));
  return router;
}

module.exports = crearRutasPerfil;
