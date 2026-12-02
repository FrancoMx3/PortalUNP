const bcrypt = require('bcryptjs');
const {
  MONTO_INSCRIPCION, UPLOADS_DIR, ARCHIVOS_CLAVE, TICKET_CLAVE, BASE_URL, PROCESO_CODIGO, CONVOCATORIA, SEDE_EXAMEN,
  VERSION, ALMACENAMIENTO, HTTPS, IS_PROD
} = require('./config');
const { logger } = require('./infrastructure/logger');
const pool = require('./db/pool');
const crearPostulanteDAO = require('./dao/postulanteDAO');
const crearPagoDAO = require('./dao/pagoDAO');
const crearEtapaDAO = require('./dao/etapaDAO');
const crearCatalogoDAO = require('./dao/catalogoDAO');
const crearUsuarioDAO = require('./dao/usuarioDAO');
const crearAdminDAO = require('./dao/adminDAO');
const crearAuditoriaDAO = require('./dao/auditoriaDAO');
const crearTicketDAO = require('./dao/ticketDAO');
const crearServicioAutenticacion = require('./services/authService');
const crearServicioRegistro = require('./services/registroService').crearServicioRegistro;
const crearServicioPerfil = require('./services/perfilService');
const crearServicioSesion = require('./services/sesionService');
const crearServicioCatalogo = require('./services/catalogoService');
const { crearServicioAdministracion } = require('./services/adminService');
const { crearServicioEventos } = require('./services/eventosService');
const crearServicioTicket = require('./services/ticketService');
const crearServicioSalud = require('./services/saludService');
const crearServicioMonitoreo = require('./services/monitoreoService');
const crearAlmacenamientoArchivos = require('./infrastructure/almacenamientoArchivos');

function crearServicios() {
  const postulanteDAO = crearPostulanteDAO(pool);
  const pagoDAO = crearPagoDAO(pool);
  const etapaDAO = crearEtapaDAO(pool);
  const catalogoDAO = crearCatalogoDAO(pool);
  const usuarioDAO = crearUsuarioDAO(pool);
  const adminDAO = crearAdminDAO(pool);
  const auditoriaDAO = crearAuditoriaDAO(pool);
  const ticketDAO = crearTicketDAO(pool);
  const ticketService = crearServicioTicket({
    ticketDAO,
    clave: TICKET_CLAVE,
    baseUrl: BASE_URL,
    proceso: PROCESO_CODIGO,
    convocatoria: CONVOCATORIA,
    sede: SEDE_EXAMEN
  });
  const almacenamiento = crearAlmacenamientoArchivos(UPLOADS_DIR, ARCHIVOS_CLAVE, { modo: ALMACENAMIENTO, pool });
  const perfilService = crearServicioPerfil({ postulanteDAO, etapaDAO, pagoDAO, almacenamiento, ticketService });
  const hasher = bcrypt;
  const registroService = crearServicioRegistro({
    postulanteDAO,
    pagoDAO,
    catalogoDAO,
    perfilService,
    almacenamiento,
    hasher,
    montoInscripcion: MONTO_INSCRIPCION
  });
  const hashFalso = bcrypt.hashSync('contrasena-falsa', 10);
  const authService = crearServicioAutenticacion({ postulanteDAO, perfilService, hasher, hashFalso });
  const sesionService = crearServicioSesion({ postulanteDAO, usuarioDAO });
  const catalogoService = crearServicioCatalogo({ catalogoDAO });
  const eventosService = crearServicioEventos({ auditoriaDAO, logger: logger() });
  const saludService = crearServicioSalud({ comprobarBD: () => pool.query('SELECT 1'), version: VERSION });
  const monitoreoService = crearServicioMonitoreo({
    saludService,
    log: logger(),
    entorno: { version: VERSION, modo: IS_PROD ? 'production' : 'development', almacenamiento: ALMACENAMIENTO, https: HTTPS }
  });
  const adminService = crearServicioAdministracion({
    usuarioDAO,
    adminDAO,
    auditoriaDAO,
    ticketService,
    almacenamiento,
    hasher,
    hashFalso
  });
  return {
    authService,
    registroService,
    perfilService,
    sesionService,
    catalogoService,
    eventosService,
    adminService,
    ticketService,
    saludService,
    monitoreoService
  };
}

module.exports = { crearServicios, pool };
