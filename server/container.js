const bcrypt = require('bcryptjs');
const { MONTO_INSCRIPCION, UPLOADS_DIR, ARCHIVOS_CLAVE } = require('./config');
const pool = require('./db/pool');
const crearPostulanteDAO = require('./dao/postulanteDAO');
const crearPagoDAO = require('./dao/pagoDAO');
const crearEtapaDAO = require('./dao/etapaDAO');
const crearCatalogoDAO = require('./dao/catalogoDAO');
const crearServicioAutenticacion = require('./services/authService');
const crearServicioRegistro = require('./services/registroService').crearServicioRegistro;
const crearServicioPerfil = require('./services/perfilService');
const crearServicioSesion = require('./services/sesionService');
const crearServicioCatalogo = require('./services/catalogoService');
const crearAlmacenamientoArchivos = require('./infrastructure/almacenamientoArchivos');

function crearServicios() {
  const postulanteDAO = crearPostulanteDAO(pool);
  const pagoDAO = crearPagoDAO(pool);
  const etapaDAO = crearEtapaDAO(pool);
  const catalogoDAO = crearCatalogoDAO(pool);
  const almacenamiento = crearAlmacenamientoArchivos(UPLOADS_DIR, ARCHIVOS_CLAVE);
  const perfilService = crearServicioPerfil({ postulanteDAO, etapaDAO, pagoDAO, almacenamiento });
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
  const authService = crearServicioAutenticacion({
    postulanteDAO,
    perfilService,
    hasher,
    hashFalso: bcrypt.hashSync('contrasena-falsa', 10)
  });
  const sesionService = crearServicioSesion({ postulanteDAO });
  const catalogoService = crearServicioCatalogo({ catalogoDAO });
  return { authService, registroService, perfilService, sesionService, catalogoService };
}

module.exports = { crearServicios, pool };
