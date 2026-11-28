const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const { DB, IS_PROD } = require('../config');
const usuariosDemo = require('./usuariosDemo');

async function crearUsuariosDemo(conn) {
  for (const u of usuariosDemo) {
    const hash = await bcrypt.hash(u.password, 10);
    const [resultado] = await conn.execute(
      `INSERT IGNORE INTO usuarios (nombres, apellidos, email, password_hash, rol, cargo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [u.nombres, u.apellidos, u.email, hash, u.rol, u.cargo]
    );
    if (resultado.affectedRows) console.log(`Usuario de prueba creado: ${u.email} (${u.rol})`);
  }
}

(async () => {
  if (!/^\w+$/.test(DB.database)) {
    console.error('DB_NAME solo puede tener letras, números y guion bajo.');
    process.exit(1);
  }
  if (!DB.user) {
    console.error('Falta DB_USER en .env.');
    process.exit(1);
  }
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  let conn;
  try {
    conn = await mysql.createConnection({
      host: DB.host,
      port: DB.port,
      user: DB.user,
      password: DB.password,
      multipleStatements: true
    });
    if (process.argv.includes('--reset')) {
      await conn.query(`DROP DATABASE IF EXISTS \`${DB.database}\``);
      console.log(`Base de datos "${DB.database}" eliminada (--reset).`);
    }
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.query(`USE \`${DB.database}\``);
    await conn.query(sql);
    if (!IS_PROD) await crearUsuariosDemo(conn);
    console.log(`Base de datos "${DB.database}" lista.`);
  } catch (e) {
    console.error('No se pudo inicializar la base de datos:', e.message);
    if (e.code === 'ER_BAD_FIELD_ERROR' || e.code === 'ER_NO_SUCH_TABLE') {
      console.error('La base es de una versión anterior. Ejecuta "npm run db:reset" (borra los datos de prueba).');
    }
    process.exitCode = 1;
  } finally {
    if (conn) await conn.end();
  }
})();
