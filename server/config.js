const crypto = require('crypto');
const path = require('path');

const ROOT = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env') });

const { version: VERSION } = require('../package.json');

const IS_PROD = process.env.NODE_ENV === 'production';
const IS_TEST = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
const PROCESO_CODIGO = process.env.PROCESO_CODIGO || '2027II';
if (!/^\d{4}I{1,2}$/.test(PROCESO_CODIGO)) throw new Error('PROCESO_CODIGO debe tener el formato 2027I o 2027II.');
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

function activado(nombre, porDefecto) {
  const valor = (process.env[nombre] || '').trim().toLowerCase();
  if (!valor) return porDefecto;
  return ['1', 'si', 'sí', 'true', 'yes'].includes(valor);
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
  // HTTPS activo delante de la aplicación (CloudFront, balanceador o Nginx con certificado).
  // Activa cookies Secure, HSTS y upgrade-insecure-requests. Por defecto sigue a NODE_ENV.
  HTTPS: activado('HTTPS', IS_PROD),
  // disco: uploads/ del servidor · bd: tabla archivos de MySQL (recomendado en AWS, el disco de la instancia no es permanente)
  ALMACENAMIENTO: (process.env.ALMACENAMIENTO || 'disco').trim().toLowerCase() === 'bd' ? 'bd' : 'disco',
  BD_INICIALIZAR: activado('BD_INICIALIZAR', false),
  // Migraciones idempotentes del esquema existente al arrancar (BD_MIGRAR=no las desactiva).
  BD_MIGRAR: activado('BD_MIGRAR', true),
  USUARIOS_DEMO: activado('USUARIOS_DEMO', !IS_PROD),
  LOG_FORMATO: (process.env.LOG_FORMATO || (IS_PROD ? 'json' : 'texto')).trim().toLowerCase(),
  VIEWS_DIR: path.join(__dirname, 'views'),
  UPLOADS_DIR: path.join(ROOT, 'uploads'),
  LOG_DIR: path.resolve(ROOT, process.env.LOG_DIR || 'logs'),
  LOG_NIVEL: process.env.LOG_NIVEL || 'info',
  MONTO_INSCRIPCION: 400.0,
  CONVOCATORIA: `Admisión ${PROCESO_CODIGO.slice(0, 4)}-${PROCESO_CODIGO.slice(4)}`,
  PROCESO_CODIGO,
  MODALIDAD: 'Examen ordinario',
  SEDE_EXAMEN: 'Ciudad Universitaria UNP · Campus Miraflores, Castilla (Piura)',
  JWT_SECRET,
  ARCHIVOS_CLAVE: claveArchivos(),
  TICKET_CLAVE: derivarClave('ticket'),
  // Acepta también las variables RDS_* que Elastic Beanstalk crea cuando la base de datos se agrega al entorno.
  DB: {
    host: process.env.DB_HOST || process.env.RDS_HOSTNAME || 'localhost',
    port: Number(process.env.DB_PORT || process.env.RDS_PORT) || 3306,
    user: process.env.DB_USER || process.env.RDS_USERNAME || '',
    password: process.env.DB_PASSWORD || process.env.RDS_PASSWORD || '',
    database: process.env.DB_NAME || process.env.RDS_DB_NAME || 'portal_unp',
    ssl: activado('DB_SSL', false)
  }
};
