const fs = require('fs');
const { PORT, UPLOADS_DIR, JWT_SECRET, ARCHIVOS_CLAVE, IS_PROD, DB } = require('./config');

function validarConfiguracion() {
  const errores = [];
  if (JWT_SECRET.length < 32) errores.push('Falta JWT_SECRET en .env (mínimo 32 caracteres). Revisa .env.example.');
  if (!ARCHIVOS_CLAVE) errores.push('Falta ARCHIVOS_CLAVE en .env (64 caracteres hexadecimales).');
  if (!DB.user) errores.push('Falta DB_USER en .env. Usa un usuario propio de MySQL (server/db/crear_usuario_app.sql).');
  if (IS_PROD && DB.user === 'root') errores.push('En producción no se permite conectarse a MySQL como root.');
  return errores;
}

function iniciarServidor() {
  const errores = validarConfiguracion();
  if (errores.length) {
    errores.forEach((mensaje) => console.error(mensaje));
    process.exitCode = 1;
    return null;
  }
  if (DB.user === 'root') {
    console.warn('Advertencia: la aplicación usa el usuario root de MySQL. Crea un usuario propio antes de publicar.');
  }

  const crearApp = require('./app');
  const { pool } = require('./container');
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const app = crearApp();
  const server = app.listen(PORT, async () => {
    console.log(`Portal UNP en http://localhost:${PORT}`);
    try {
      await pool.query('SELECT 1');
      console.log('Conexión a MySQL correcta.');
    } catch (error) {
      console.error('No se pudo conectar a MySQL:', error.message);
      console.error('Revisa los datos DB_* de tu .env y ejecuta "npm run db:init".');
    }
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`El puerto ${PORT} ya está en uso. Cierra el otro servidor o cambia PORT en .env.`);
    } else {
      console.error('No se pudo iniciar el servidor:', error.message);
    }
    process.exitCode = 1;
  });
  return server;
}

if (require.main === module) iniciarServidor();

module.exports = { iniciarServidor, validarConfiguracion };
