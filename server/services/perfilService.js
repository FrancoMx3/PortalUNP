const { PROCESO_CODIGO } = require('../config');
const ApplicationError = require('../models/applicationError');
const { generarCodigoPostulante, validarImagenes } = require('../models/postulante');

const { MAX_REENVIOS } = require('../models/bajaDocumental');

function crearServicioPerfil({ postulanteDAO, etapaDAO, pagoDAO, almacenamiento, ticketService = null }) {
  return {
    async obtenerPerfil(id) {
      const postulante = await postulanteDAO.buscarPerfil(id);
      if (!postulante) return null;
      postulante.codigo = generarCodigoPostulante(PROCESO_CODIGO, postulante.id);
      const [etapas, pago, ticket] = await Promise.all([
        etapaDAO.listarPorPostulante(id),
        pagoDAO.buscarPorPostulante(id),
        ticketService ? ticketService.obtenerTicket(id) : null
      ]);
      return { postulante, etapas, pago, ticket };
    },

    async reenviarDocumentos(id, files, ip) {
      const actuales = await postulanteDAO.buscarDocumentos(id);
      if (!actuales) throw new ApplicationError(401, 'Cuenta no encontrada.');
      if (actuales.reenvios >= MAX_REENVIOS) throw new ApplicationError(409, 'Alcanzaste los tres reenvíos permitidos.');
      if (actuales.estado !== 'Observado') {
        throw new ApplicationError(409, 'Solo puedes volver a enviar documentos cuando Admisión los observa.');
      }
      const campos = {};
      const imagenes = validarImagenes(files, campos, false);
      if (Object.keys(campos).length) {
        throw new ApplicationError(400, Object.values(campos)[0], { campos });
      }
      if (!Object.keys(imagenes).length) {
        throw new ApplicationError(400, 'Adjunta al menos una imagen para reemplazar.');
      }
      const nuevos = {};
      try {
        for (const [campo, imagen] of Object.entries(imagenes)) {
          nuevos[campo] = await almacenamiento.guardar(imagen.buffer, imagen.tipo);
        }
        if (!(await postulanteDAO.reemplazarDocumentos(id, nuevos, Number(actuales.reenvios), ip))) {
          throw new ApplicationError(409, 'Tus documentos ya no están observados.');
        }
      } catch (error) {
        await Promise.all(Object.values(nuevos).map((n) => almacenamiento.eliminar(n).catch(() => {})));
        throw error;
      }
      await Promise.all(Object.keys(nuevos).map((campo) => actuales[campo]
        ? almacenamiento.eliminar(actuales[campo]).catch(() => {})
        : null));
      return this.obtenerPerfil(id);
    },

    async obtenerFoto(id) {
      const nombre = await postulanteDAO.buscarFoto(id);
      if (!nombre) return null;
      return { buffer: await almacenamiento.leer(nombre), tipo: almacenamiento.tipo(nombre) };
    }
  };
}

module.exports = crearServicioPerfil;
