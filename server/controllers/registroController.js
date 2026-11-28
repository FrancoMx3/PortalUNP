const { iniciarRegistro, iniciarSesion, cerrarCookies, leer } = require('../security/session');
const { eventosNulos } = require('../services/eventosService');

function crearControladorRegistro(registroService, eventos = eventosNulos) {
  function evento(req, accion, id, detalle) {
    return eventos.registrar({ actorTipo: 'POSTULANTE', actorId: id, accion, postulanteId: id, detalle, ip: req.ip });
  }

  return {
    registrarBasico: async (req, res) => {
      const idRegistro = leer(req.cookies && req.cookies.registro, 'registro');
      const resultado = await registroService.registrarBasico(req.body, idRegistro);
      iniciarRegistro(res, resultado.id);
      await evento(req, 'REGISTRO_BASICO', resultado.id, resultado.status === 201 ? 'nuevo borrador' : 'borrador retomado');
      res.status(resultado.status).json({ pagado: resultado.pagado });
    },

    registrarPago: async (req, res) => {
      const pago = await registroService.registrarPago(req.registroId);
      await evento(req, 'PAGO_REGISTRADO', req.registroId, pago.referencia);
      res.json(pago);
    },

    completarRegistro: async (req, res) => {
      const resultado = await registroService.completarRegistro({
        id: req.registroId,
        body: req.body,
        files: req.files
      });
      cerrarCookies(res, 'registro');
      iniciarSesion(res, resultado.id, 0);
      await evento(req, 'REGISTRO_COMPLETO', resultado.id, null);
      res.status(201).json(resultado.perfil);
    }
  };
}

module.exports = crearControladorRegistro;
