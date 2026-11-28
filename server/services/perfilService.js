const { PROCESO_CODIGO } = require('../config');
const { generarCodigoPostulante } = require('../models/postulante');

function crearServicioPerfil({ postulanteDAO, etapaDAO, pagoDAO, almacenamiento }) {
  return {
    async obtenerPerfil(id) {
      const postulante = await postulanteDAO.buscarPerfil(id);
      if (!postulante) return null;
      postulante.codigo = generarCodigoPostulante(PROCESO_CODIGO, postulante.id);
      const [etapas, pago] = await Promise.all([
        etapaDAO.listarPorPostulante(id),
        pagoDAO.buscarPorPostulante(id)
      ]);
      return { postulante, etapas, pago };
    },

    async obtenerFoto(id) {
      const nombre = await postulanteDAO.buscarFoto(id);
      if (!nombre) return null;
      return { buffer: await almacenamiento.leer(nombre), tipo: almacenamiento.tipo(nombre) };
    }
  };
}

module.exports = crearServicioPerfil;
