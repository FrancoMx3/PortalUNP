const multer = require('multer');
const { MAX_BYTES } = require('../models/documento');

const CAMPOS = [
  { name: 'foto', maxCount: 1 },
  { name: 'dni_frente', maxCount: 1 },
  { name: 'dni_reverso', maxCount: 1 }
];

function crearSubida() {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_BYTES, files: 3 }
  }).fields(CAMPOS);
}

const subirDocumentosRegistro = crearSubida();
const subirDocumentosObservados = crearSubida();

module.exports = { subirDocumentosRegistro, subirDocumentosObservados };
