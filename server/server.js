const fs = require('fs');
const {
  PORT, UPLOADS_DIR, JWT_SECRET, ARCHIVOS_CLAVE, IS_PROD, DB, VERSION, BD_INICIALIZAR, BD_MIGRAR, USUARIOS_DEMO, ALMACENAMIENTO, HTTPS
} = require('./config');
const { logger } = require('./infrastructure/logger');
const { inicializarBaseDatos } = require('./db/inicializar');
const { aplicarMigraciones } = require('./db/migraciones');

function validarConfiguracion() {
  const errores = [];
  if (JWT_SECRET.length < 32) errores.push('Falta JWT_SECRET en .env (mínimo 32 caracteres). Revisa .env.example.');
  if (!ARCHIVOS_CLAVE) errores.push('Falta ARCHIVOS_CLAVE en .env (64 caracteres hexadecimales).');
  if (!DB.user) errores.push('Falta DB_USER en .env. Usa un usuario propio de MySQL (server/db/crear_usuario_app.sql).');
  if (IS_PROD && DB.user === 'root') errores.push('En producción no se permite conectarse a MySQL como root.');
  return errores;
}

function iniciarServidor() {
  const log = logger();
  const errores = validarConfiguracion();
  if (errores.length) {
    errores.forEach((mensaje) => log.error('CONFIGURACION_INVALIDA', { tipo: 'excepcion', detalle: mensaje }));
    process.exitCode = 1;
    return null;
  }
  if (DB.user === 'root') {
    log.warn('ADVERTENCIA_CONFIGURACION', { detalle: 'La aplicación usa el usuario root de MySQL. Crea un usuario propio antes de publicar.' });
  }

  const crearApp = require('./app');
  const { pool } = require('./container');
  if (ALMACENAMIENTO === 'disco') fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const app = crearApp();
  const server = app.listen(PORT, async () => {
    log.info('SISTEMA_INICIO', {
      tipo: 'sistema', version: VERSION, url: `http://localhost:${PORT}`, entorno: IS_PROD ? 'production' : 'development',
      almacenamiento: ALMACENAMIENTO, https: HTTPS
    });
    console.log(`Portal UNP en http://localhost:${PORT}`);
    if (BD_INICIALIZAR) {
      try {
        await inicializarBaseDatos({ demo: USUARIOS_DEMO, avisar: (detalle) => log.info('BD_INICIALIZADA', { tipo: 'sistema', detalle }) });
      } catch (error) {
        log.error('BD_INICIALIZADA', { tipo: 'excepcion', estado: 'error', error: error.code || error.message });
      }
    }
    try {
      await pool.query('SELECT 1');
      log.info('BD_CONEXION', { tipo: 'sistema', estado: 'ok', base: DB.database });
      console.log('Conexión a MySQL correcta.');
      if (BD_MIGRAR) {
        try {
          await aplicarMigraciones(pool, (detalle) => log.info('BD_MIGRACION', { tipo: 'sistema', estado: 'aplicada', detalle }));
        } catch (error) {
          log.error('BD_MIGRACION', { tipo: 'excepcion', estado: 'error', error: error.code || error.message });
        }
      }
    } catch (error) {
      log.error('BD_CONEXION', { tipo: 'excepcion', estado: 'error', error: error.code || error.message });
      console.error('Revisa los datos DB_* de tu .env y ejecuta "npm run db:init".');
    }
  });

  server.on('error', (error) => {
    const detalle = error.code === 'EADDRINUSE'
      ? `El puerto ${PORT} ya está en uso. Cierra el otro servidor o cambia PORT en .env.`
      : error.message;
    log.error('SISTEMA_ERROR_INICIO', { tipo: 'excepcion', detalle });
    process.exitCode = 1;
  });

  function detener(senal) {
    log.info('SISTEMA_DETENIDO', { tipo: 'sistema', senal });
    server.close(() => {
      pool.end().catch(() => {}).finally(() => {
        log.cerrar();
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(0), 5000).unref();
  }
  process.on('SIGINT', () => detener('SIGINT'));
  process.on('SIGTERM', () => detener('SIGTERM'));
  process.on('unhandledRejection', (motivo) => {
    log.error('EXCEPCION_NO_CONTROLADA', { tipo: 'excepcion', error: String(motivo && motivo.message ? motivo.message : motivo) });
  });
  process.on('uncaughtException', (error) => {
    log.error('EXCEPCION_NO_CONTROLADA', { tipo: 'excepcion', error: error.message, pila: String(error.stack).split('\n').slice(0, 6).join(' | ') });
    log.cerrar();
    process.exit(1);
  });
  return server;
}

if (require.main === module) iniciarServidor();

module.exports = { iniciarServidor, validarConfiguracion };
