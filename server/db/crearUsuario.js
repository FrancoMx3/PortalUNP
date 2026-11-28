// Crea un usuario del personal de Admisión. Uso:
//   npm run usuario:crear -- --email jperez@unp.edu.pe --rol DIRECTOR --nombres "Juan" --apellidos "Pérez Ruiz" --cargo "Director de Admisión"
// La contraseña se toma de la variable NUEVA_CLAVE o se genera y se muestra una sola vez.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const { DB } = require('../config');
const { ROLES } = require('../security/permisos');

function argumento(nombre) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > -1 ? String(process.argv[i + 1] || '').trim() : '';
}

(async () => {
  const datos = {
    email: argumento('email').toLowerCase(),
    rol: argumento('rol').toUpperCase(),
    nombres: argumento('nombres'),
    apellidos: argumento('apellidos'),
    cargo: argumento('cargo') || 'Personal de Admisión'
  };
  if (!/^[^\s@]+@unp\.edu\.pe$/.test(datos.email) || !ROLES[datos.rol] || !datos.nombres || !datos.apellidos) {
    console.error(`Datos incompletos. Roles válidos: ${Object.keys(ROLES).join(', ')}. El correo debe ser @unp.edu.pe.`);
    process.exit(1);
  }
  const clave = process.env.NUEVA_CLAVE || crypto.randomBytes(9).toString('base64url');
  if (clave.length < 10) {
    console.error('La contraseña debe tener al menos 10 caracteres.');
    process.exit(1);
  }
  const conn = await mysql.createConnection(DB);
  try {
    await conn.execute(
      'INSERT INTO usuarios (nombres, apellidos, email, password_hash, rol, cargo) VALUES (?, ?, ?, ?, ?, ?)',
      [datos.nombres, datos.apellidos, datos.email, await bcrypt.hash(clave, 10), datos.rol, datos.cargo]
    );
    console.log(`Usuario ${datos.email} creado con el rol ${datos.rol}.`);
    if (!process.env.NUEVA_CLAVE) console.log(`Contraseña inicial (guárdala ahora, no se vuelve a mostrar): ${clave}`);
  } catch (error) {
    console.error(error.code === 'ER_DUP_ENTRY' ? 'Ya existe un usuario con ese correo.' : error.message);
    process.exitCode = 1;
  } finally {
    await conn.end();
  }
})();
