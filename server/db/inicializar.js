const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const { DB } = require('../config');
const usuariosDemo = require('./usuariosDemo');

async function crearUsuariosDemo(conn, avisar) {
  for (const u of usuariosDemo) {
    const hash = await bcrypt.hash(u.password, 10);
    const [resultado] = await conn.execute(
      `INSERT IGNORE INTO usuarios (nombres, apellidos, email, password_hash, rol, cargo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [u.nombres, u.apellidos, u.email, hash, u.rol, u.cargo]
    );
    if (resultado.affectedRows) avisar(`Usuario de prueba creado: ${u.email} (${u.rol})`);
  }
}

// Crea la base de datos y las tablas (schema.sql es idempotente: CREATE TABLE IF NOT EXISTS e INSERT IGNORE).
// Se usa desde "npm run db:init" y, con BD_INICIALIZAR=si, al arrancar el servidor en AWS.
async function inicializarBaseDatos({ reset = false, demo = false, avisar = () => {} } = {}) {
  if (!/^\w+$/.test(DB.database)) throw new Error('DB_NAME solo puede tener letras, números y guion bajo.');
  if (!DB.user) throw new Error('Falta DB_USER.');
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  const conn = await mysql.createConnection({
    host: DB.host,
    port: DB.port,
    user: DB.user,
    password: DB.password,
    ...(DB.ssl ? { ssl: 'Amazon RDS' } : {}),
    multipleStatements: true
  });
  try {
    if (reset) {
      await conn.query(`DROP DATABASE IF EXISTS \`${DB.database}\``);
      avisar(`Base de datos "${DB.database}" eliminada (--reset).`);
    }
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`USE \`${DB.database}\``);
    await conn.query(sql);
    await conn.query(fs.readFileSync(path.join(__dirname, 'bajas_documentales.sql'), 'utf8'));
    await conn.query(fs.readFileSync(path.join(__dirname, 'devolucion_pagos.sql'), 'utf8'));
    const [[columna]] = await conn.query("SHOW COLUMNS FROM usuarios LIKE 'rol'");
    if (columna.Type === "enum('DIRECTOR','VERIFICADOR','TESORERIA','MESA_AYUDA')") {
      await conn.query("ALTER TABLE usuarios MODIFY rol ENUM('DIRECTOR','VERIFICADOR','TESORERIA','MESA_AYUDA','INSTITUCION') NOT NULL");
    }
    if (demo) await crearUsuariosDemo(conn, avisar);
    avisar(`Base de datos "${DB.database}" lista.`);
  } finally {
    await conn.end();
  }
}

module.exports = { inicializarBaseDatos };
