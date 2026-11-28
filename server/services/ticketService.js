const ApplicationError = require('../models/applicationError');
const { firmarCodigo, firmaValida, urlVerificacion, iniciales } = require('../models/ticket');
const { generarCodigoPostulante } = require('../models/postulante');

const MENSAJES = {
  SIN_ESCUELA: 'El postulante no tiene escuela profesional registrada.',
  NO_APROBADO: 'Primero deben aprobarse los documentos del postulante.',
  YA_EMITIDO: 'El postulante ya tiene un ticket emitido.'
};

function crearServicioTicket({ ticketDAO, clave, baseUrl, proceso, convocatoria, sede }) {
  if (!clave) throw new Error('Falta la clave para firmar tickets (JWT_SECRET).');

  function presentar(ticket) {
    if (!ticket) return null;
    const firma = firmarCodigo(ticket.codigo, clave);
    return {
      codigo: ticket.codigo,
      convocatoria,
      sede,
      turno: ticket.turno,
      fechaExamen: ticket.fechaExamen,
      horaApertura: ticket.horaApertura,
      horaCierre: ticket.horaCierre,
      horaInicio: ticket.horaInicio,
      horaFin: ticket.horaFin,
      aula: ticket.aula,
      pabellon: ticket.pabellon,
      piso: ticket.piso,
      puerta: ticket.puerta,
      asiento: ticket.asiento,
      emitidoEn: ticket.emitidoEn,
      firma,
      urlVerificacion: urlVerificacion(baseUrl, ticket.codigo, firma)
    };
  }

  return {
    async obtenerTicket(postulanteId) {
      return presentar(await ticketDAO.buscarPorPostulante(postulanteId));
    },

    async emitir(postulanteId, usuarioId) {
      const codigo = generarCodigoPostulante(proceso, postulanteId);
      const resultado = await ticketDAO.emitir(postulanteId, codigo, usuarioId);
      if (resultado.error === 'SIN_AFORO') {
        throw new ApplicationError(409, `No hay aforo disponible en el ${resultado.turno}. El ticket queda pendiente.`);
      }
      if (resultado.error) throw new ApplicationError(409, MENSAJES[resultado.error]);
      return presentar(await ticketDAO.buscarPorPostulante(postulanteId));
    },

    async anular(postulanteId) {
      const ticket = await ticketDAO.buscarPorPostulante(postulanteId);
      if (!ticket || !(await ticketDAO.anular(postulanteId))) {
        throw new ApplicationError(404, 'El postulante no tiene un ticket emitido.');
      }
      return { codigo: ticket.codigo };
    },

    // Verificación pública del QR: solo datos mínimos para el control de ingreso.
    async verificar(codigoRecibido, firmaRecibida) {
      const codigo = String(codigoRecibido || '').trim().toUpperCase();
      if (!/^\d{4}[A-Z]{1,3}-\d{5}$/.test(codigo) || !firmaValida(codigo, firmaRecibida, clave)) {
        return { valido: false, motivo: 'El código QR no es válido o fue alterado.' };
      }
      const ticket = await ticketDAO.buscarPorCodigo(codigo);
      if (!ticket) return { valido: false, motivo: 'El ticket fue anulado o no existe.' };
      return {
        valido: true,
        codigo: ticket.codigo,
        postulante: `${iniciales(ticket.nombres)} ${ticket.apellidos.split(/\s+/)[0]}`,
        dni: `****${String(ticket.dni).slice(-4)}`,
        escuela: ticket.escuela,
        area: ticket.areaCodigo ? `${ticket.areaCodigo} · ${ticket.area}` : null,
        turno: ticket.turno,
        fechaExamen: ticket.fechaExamen,
        horaInicio: ticket.horaInicio,
        aula: ticket.aula,
        pabellon: ticket.pabellon,
        puerta: ticket.puerta,
        asiento: ticket.asiento,
        convocatoria
      };
    },

    async ocupacionAulas() {
      return ticketDAO.ocupacion();
    }
  };
}

module.exports = crearServicioTicket;
