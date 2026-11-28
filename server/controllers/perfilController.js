const { MIME } = require('../models/documento');

const { eventosNulos } = require('../services/eventosService');

function crearControladorPerfil(perfilService, eventos = eventosNulos) {
  return {
    obtenerPerfil: async (req, res) => {
      const perfil = await perfilService.obtenerPerfil(req.userId);
      if (!perfil) return res.status(401).json({ error: 'Cuenta no encontrada.' });
      res.json(perfil);
    },

    reenviarDocumentos: async (req, res) => {
      const resultado = await perfilService.reenviarDocumentos(req.userId, req.files || {});
      await eventos.registrar({
        actorTipo: 'POSTULANTE', actorId: req.userId, accion: 'DOCUMENTOS_REENVIADOS',
        postulanteId: req.userId, detalle: resultado.reemplazados.join(', '), ip: req.ip
      });
      res.json(resultado.perfil);
    },

    obtenerFoto: async (req, res) => {
      const archivo = await perfilService.obtenerFoto(req.userId);
      if (!archivo) return res.status(404).end();
      res.type(MIME[archivo.tipo] || 'application/octet-stream');
      res.set('Cache-Control', 'private, no-store');
      res.send(archivo.buffer);
    }
  };
}

module.exports = crearControladorPerfil;
