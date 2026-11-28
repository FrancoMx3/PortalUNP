const { iniciarSesion, leerToken, cerrarCookies, DURACION } = require('../security/session');

function crearControladorAutenticacion(authService, sesionService) {
  return {
    iniciarSesion: async (req, res) => {
      const resultado = await authService.iniciarSesion(
        req.body && req.body.email,
        req.body && req.body.password
      );
      iniciarSesion(res, resultado.id, resultado.version);
      res.json(resultado.perfil);
    },

    cerrarSesion: async (req, res) => {
      const datos = leerToken(req.cookies && req.cookies[DURACION.sesion.cookie], 'sesion');
      if (datos) await sesionService.cerrarSesionPostulante(datos.id);
      cerrarCookies(res, 'sesion', 'registro');
      res.json({ ok: true });
    }
  };
}

module.exports = crearControladorAutenticacion;
