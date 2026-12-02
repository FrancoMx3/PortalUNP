const mysql = require('mysql2/promise');
const { DB } = require('../config');

const { ssl, ...conexion } = DB;

// Con DB_SSL=si la conexión a Amazon RDS va cifrada y se valida con los certificados de AWS.
module.exports = mysql.createPool({
  ...conexion,
  ...(ssl ? { ssl: 'Amazon RDS' } : {}),
  charset: 'utf8mb4',
  waitForConnections: true,
  connectionLimit: 10
});
