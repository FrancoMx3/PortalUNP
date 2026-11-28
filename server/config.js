const crypto = require('crypto');
const path = require('path');

const ROOT = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env') });

const { version: VERSION } = require('../package.json');

const IS_PROD = process.env.NODE_ENV === 'production';
const IS_TEST = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET || '';

function derivarClave(etiqueta) {
  if (!JWT_SECRET) return null;
  return Buffer.from(crypto.hkdfSync('sha256', JWT_SECRET, 'portalunp', etiqueta, 32));
}

function claveArchivos() {
  const valor = (process.env.ARCHIVOS_CLAVE || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(valor)) return Buffer.from(valor, 'hex');
  return IS_PROD ? null : derivarClave('archivos');
}

function proxyConfiable() {
  const valor = (process.env.TRUST_PROXY || '').trim();
  if (!valor) return false;
  return /^\d+$/.test(valor) ? Number(valor) : valor;
}

module.exports = {
  VERSION,
  ROOT,
  PORT,
  IS_PROD,
  IS_TEST,
  BASE_URL: (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, ''),
  TRUST_PROXY: proxyConfiable(),
  VIEWS_DIR: path.join(__dirname, 'views'),
  UPLOADS_DIR: path.join(ROOT, 'uploads'),
  LOG_DIR: path.resolve(ROOT, process.env.LOG_DIR || 'logs'),
  LOG_NIVEL: process.env.LOG_NIVEL || 'info',
  MONTO_INSCRIPCION: 400.0,
  CONVOCATORIA: 'Admisión 2027-II',
  PROCESO_CODIGO: '2027II',
  MODALIDAD: 'Examen ordinario',
  SEDE_EXAMEN: 'Ciudad Universitaria UNP · Campus Miraflores, Castilla (Piura)',
  JWT_SECRET,
  ARCHIVOS_CLAVE: claveArchivos(),
  TICKET_CLAVE: derivarClave('ticket'),
  DB: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'portal_unp'
  }
};
