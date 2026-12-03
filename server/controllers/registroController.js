const { iniciarRegistro, iniciarSesion, cerrarCookies, leer } = require('../security/session');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config');
const ApplicationError = require('../models/applicationError');
const consultarIdentidad = require('../infrastructure/identidadDni');
const { eventosNulos } = require('../services/eventosService');

function crearControladorRegistro(registroService, eventos = eventosNulos, consultar = consultarIdentidad) {
  function evento(req, accion, id, detalle) {
    return eventos.registrar({ actorTipo: 'POSTULANTE', actorId: id, accion, postulanteId: id, detalle, ip: req.ip });
  }

  return {
    consultarDni: async (req, res) => {
      await registroService.validarDniDisponible(req.body?.dni);
      const identidad = await consultar(req.body.dni);
      const comprobante = jwt.sign({ ...identidad, typ: 'identidad' }, JWT_SECRET, { expiresIn: '15m' });
      res.set('Cache-Control', 'no-store').json({ ...identidad, comprobante });
    },

    registrarBasico: async (req, res) => {
      const idRegistro = leer(req.cookies && req.cookies.registro, 'registro');
      let identidad;
      try {
        identidad = jwt.verify(req.body?.comprobante, JWT_SECRET, { algorithms: ['HS256'] });
      } catch { /* La consulta debe seguir vigente. */ }
      if (!identidad || identidad.typ !== 'identidad' || identidad.dni !== req.body.dni) {
        throw new ApplicationError(400, 'Vuelve a consultar el DNI antes de continuar.');
      }
      const resultado = await registroService.registrarBasico({
        dni: identidad.dni, nombres: identidad.nombres, apellidos: identidad.apellidos, emailPersonal: req.body.emailPersonal
      }, idRegistro);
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
