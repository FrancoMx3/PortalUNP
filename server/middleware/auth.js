const { leerToken, leer, DURACION } = require('../security/session');

const SESION_EXPIRADA = 'Tu sesión expiró. Inicia sesión nuevamente.';

function crearMiddlewareAuth(sesionService) {
  async function requireAuth(req, res, next) {
    try {
      const datos = leerToken(req.cookies && req.cookies[DURACION.sesion.cookie], 'sesion');
      if (!datos) return res.status(401).json({ error: SESION_EXPIRADA });
      const vigente = await sesionService.versionPostulante(datos.id);
      if (vigente === null || vigente !== datos.version) {
        return res.status(401).json({ error: SESION_EXPIRADA });
      }
      req.userId = datos.id;
      next();
    } catch (error) {
      next(error);
    }
  }

  function requireRegistro(req, res, next) {
    const id = leer(req.cookies && req.cookies[DURACION.registro.cookie], 'registro');
    if (!id) return res.status(401).json({ error: 'Tu registro expiró. Vuelve a empezar desde el paso 1.' });
    req.registroId = id;
    next();
  }

  return { requireAuth, requireRegistro };
}

module.exports = { crearMiddlewareAuth, SESION_EXPIRADA };
