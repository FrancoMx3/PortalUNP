const { iniciarRegistro, iniciarSesion, cerrarCookies, leer } = require('../security/session');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config');
const ApplicationError = require('../models/applicationError');
const consultarIdentidad = require('../infrastructure/identidadDni');
const { eventosNulos } = require('../services/eventosService');

const PATRON_NOMBRE = /^[\p{L}\p{M}][\p{L}\p{M} '\u2019-]*$/u;

function crearControladorRegistro(registroService, eventos = eventosNulos, consultar = consultarIdentidad) {
  function evento(req, accion, id, detalle) {
    return eventos.registrar({ actorTipo: 'POSTULANTE', actorId: id, accion, postulanteId: id, detalle, ip: req.ip });
  }

  return {
    consultarDni: async (req, res) => {
      await registroService.validarDniDisponible(req.body?.dni);
      let identidad;
      try {
        identidad = await consultar(req.body.dni);
      } catch (error) {
        if (error.details?.permitirIngresoManual !== true) throw error;
        const permisoManual = jwt.sign(
          { dni: req.body.dni, typ: 'identidad_manual_fallback' },
          JWT_SECRET,
          { expiresIn: '15m' }
        );
        res.set('Cache-Control', 'no-store').status(error.status).json({
          error: error.message,
          codigo: error.details.codigo,
          permisoManual
        });
        return;
      }
      const comprobante = jwt.sign({ ...identidad, typ: 'identidad' }, JWT_SECRET, { expiresIn: '15m' });
      res.set('Cache-Control', 'no-store').json({ ...identidad, comprobante });
    },

    confirmarIdentidadManual: async (req, res) => {
      const dni = String(req.body?.dni || '').trim();
      let permiso;
      try {
        permiso = jwt.verify(req.body?.permisoManual, JWT_SECRET, { algorithms: ['HS256'] });
      } catch { /* Solo una consulta fallida reciente puede habilitar este flujo. */ }
      if (!permiso || permiso.typ !== 'identidad_manual_fallback' || permiso.dni !== dni) {
        throw new ApplicationError(403, 'Vuelve a consultar el DNI para habilitar esta alternativa.');
      }
      const nombres = String(req.body?.nombres || '').trim().replace(/\s+/g, ' ');
      const apellidos = String(req.body?.apellidos || '').trim().replace(/\s+/g, ' ');
      if (!/^\d{8}$/.test(dni)) throw new ApplicationError(400, 'El DNI debe tener exactamente ocho dígitos.');
      if (nombres.length < 2 || nombres.length > 80 || !PATRON_NOMBRE.test(nombres)
          || apellidos.length < 2 || apellidos.length > 80 || !PATRON_NOMBRE.test(apellidos)) {
        throw new ApplicationError(400, 'Revisa los nombres y apellidos; deben coincidir con el DNI.');
      }
      await registroService.validarDniDisponible(dni);
      const identidad = { dni, nombres, apellidos, origen: 'manual', typ: 'identidad' };
      const comprobante = jwt.sign(identidad, JWT_SECRET, { expiresIn: '15m' });
      res.set('Cache-Control', 'no-store').json({ ...identidad, comprobante });
    },

    registrarBasico: async (req, res) => {
      const idRegistro = leer(req.cookies && req.cookies.registro, 'registro');
      let identidad;
      try {
        identidad = jwt.verify(req.body?.comprobante, JWT_SECRET, { algorithms: ['HS256'] });
      } catch { /* La consulta debe seguir vigente. */ }
      if (!identidad || identidad.typ !== 'identidad' || identidad.dni !== req.body.dni
          || !['decolecta.com', 'manual'].includes(identidad.origen)) {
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
