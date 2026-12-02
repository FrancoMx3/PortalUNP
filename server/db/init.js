const { USUARIOS_DEMO } = require('../config');
const { inicializarBaseDatos } = require('./inicializar');

inicializarBaseDatos({ reset: process.argv.includes('--reset'), demo: USUARIOS_DEMO, avisar: (m) => console.log(m) })
  .catch((e) => {
    console.error('No se pudo inicializar la base de datos:', e.message);
    if (e.code === 'ER_BAD_FIELD_ERROR' || e.code === 'ER_NO_SUCH_TABLE') {
      console.error('La base es de una versión anterior. Ejecuta "npm run db:reset" (borra los datos de prueba).');
    }
    process.exitCode = 1;
  });
