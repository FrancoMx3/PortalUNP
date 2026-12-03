const express = require('express');
const cookieParser = require('cookie-parser');
const { VIEWS_DIR, TRUST_PROXY } = require('./config');
const { cabecerasSeguridad } = require('./security/cabeceras');
const { crearMiddlewareAuth } = require('./middleware/auth');
const { eventosNulos } = require('./services/eventosService');
const crearControladorAutenticacion = require('./controllers/authController');
const crearControladorRegistro = require('./controllers/registroController');
const crearControladorPerfil = require('./controllers/perfilController');
const crearControladorCatalogo = require('./controllers/catalogoController');
const crearControladorAdministracion = require('./controllers/adminController');
const crearControladorVerificacion = require('./controllers/verificacionController');
const crearRutasAutenticacion = require('./routes/auth');
const crearRutasRegistro = require('./routes/registro');
const crearRutasPerfil = require('./routes/perfil');
const crearRutasCatalogo = require('./routes/catalogo');
const crearRutasAdministracion = require('./routes/admin');
const crearRutasVerificacion = require('./routes/verificacion');
const crearRutasSalud = require('./routes/salud');
const registroSolicitudes = require('./middleware/registroSolicitudes');
const errorHandler = require('./middleware/errorHandler');
const { logger } = require('./infrastructure/logger');

function crearApp(servicios) {
  const d = servicios || require('./container').crearServicios();
  const eventos = d.eventosService || eventosNulos;
  const auth = crearMiddlewareAuth(d.sesionService);
  const app = express();
  app.disable('x-powered-by');
  if (TRUST_PROXY) app.set('trust proxy', TRUST_PROXY);
  app.use(registroSolicitudes(d.logger || logger()));
  app.use(cabecerasSeguridad());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  if (d.saludService) app.use('/api', crearRutasSalud(d.saludService));
  app.use('/api', crearRutasAutenticacion(crearControladorAutenticacion(d.authService, d.sesionService, eventos)));
  app.use('/api', crearRutasRegistro(crearControladorRegistro(d.registroService, eventos, d.consultarIdentidad), auth));
  app.use('/api', crearRutasPerfil(crearControladorPerfil(d.perfilService), auth));
  if (d.catalogoService) app.use('/api', crearRutasCatalogo(crearControladorCatalogo(d.catalogoService)));
  if (d.ticketService) app.use('/api', crearRutasVerificacion(crearControladorVerificacion(d.ticketService)));
  if (d.adminService) {
    app.use('/api', crearRutasAdministracion(crearControladorAdministracion(d.adminService, d.sesionService, eventos, d.monitoreoService), auth));
  }
  app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
  app.use(express.static(VIEWS_DIR));
  app.use(errorHandler);
  return app;
}

module.exports = crearApp;
