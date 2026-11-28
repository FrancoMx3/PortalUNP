const express = require('express');
const cookieParser = require('cookie-parser');
const { VIEWS_DIR, TRUST_PROXY } = require('./config');
const { cabecerasSeguridad } = require('./security/cabeceras');
const { crearMiddlewareAuth } = require('./middleware/auth');
const crearControladorAutenticacion = require('./controllers/authController');
const crearControladorRegistro = require('./controllers/registroController');
const crearControladorPerfil = require('./controllers/perfilController');
const crearControladorCatalogo = require('./controllers/catalogoController');
const crearRutasAutenticacion = require('./routes/auth');
const crearRutasRegistro = require('./routes/registro');
const crearRutasPerfil = require('./routes/perfil');
const crearRutasCatalogo = require('./routes/catalogo');
const errorHandler = require('./middleware/errorHandler');

function crearApp(servicios) {
  const dependencias = servicios || require('./container').crearServicios();
  const auth = crearMiddlewareAuth(dependencias.sesionService);
  const app = express();
  app.disable('x-powered-by');
  if (TRUST_PROXY) app.set('trust proxy', TRUST_PROXY);
  app.use(cabecerasSeguridad());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', crearRutasAutenticacion(
    crearControladorAutenticacion(dependencias.authService, dependencias.sesionService)
  ));
  app.use('/api', crearRutasRegistro(crearControladorRegistro(dependencias.registroService), auth));
  app.use('/api', crearRutasPerfil(crearControladorPerfil(dependencias.perfilService), auth));
  app.use('/api', crearRutasCatalogo(crearControladorCatalogo(dependencias.catalogoService)));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
  app.use(express.static(VIEWS_DIR));
  app.use(errorHandler);
  return app;
}

module.exports = crearApp;
