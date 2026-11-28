const { iniciarSesion, leerToken, cerrarCookies, DURACION } = require('../security/session');
const { eventosNulos } = require('../services/eventosService');

function crearControladorAutenticacion(authService, sesionService, eventos = eventosNulos) {
  return {
    iniciarSesion: async (req, res) => {
      const email = req.body && req.body.email;
      try {
        const resultado = await authService.iniciarSesion(email, req.body && req.body.password);
        iniciarSesion(res, resultado.id, resultado.version);
        await eventos.registrar({
          actorTipo: 'POSTULANTE', actorId: resultado.id, accion: 'SESION_INICIO', postulanteId: resultado.id, ip: req.ip
        });
        res.json(resultado.perfil);
      } catch (error) {
        if (error.status === 401) {
          await eventos.registrar({
            actorTipo: 'SISTEMA', accion: 'SESION_FALLIDA', detalle: String(email || '').slice(0, 120), ip: req.ip
          });
        }
        throw error;
      }
    },

    cerrarSesion: async (req, res) => {
      const datos = leerToken(req.cookies && req.cookies[DURACION.sesion.cookie], 'sesion');
      if (datos) {
        await sesionService.cerrarSesionPostulante(datos.id);
        await eventos.registrar({
          actorTipo: 'POSTULANTE', actorId: datos.id, accion: 'SESION_CIERRE', postulanteId: datos.id, ip: req.ip
        });
      }
      cerrarCookies(res, 'sesion', 'registro');
      res.json({ ok: true });
    }
  };
}

module.exports = crearControladorAutenticacion;
