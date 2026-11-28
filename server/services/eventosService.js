// Registra los eventos importantes en la bitácora de auditoría. Un fallo al registrar
// nunca interrumpe la operación del usuario.
function crearServicioEventos({ auditoriaDAO, logger = null }) {
  return {
    async registrar(evento) {
      if (logger) logger.evento(evento);
      if (!auditoriaDAO) return;
      try {
        await auditoriaDAO.registrar(evento);
      } catch (error) {
        if (logger) logger.error('No se pudo guardar el evento de auditoría', { accion: evento.accion, error: error.message });
      }
    }
  };
}

const eventosNulos = { registrar: async () => {} };

module.exports = { crearServicioEventos, eventosNulos };
