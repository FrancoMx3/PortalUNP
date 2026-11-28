const { IS_PROD } = require('../config');

const POLITICA_CONTENIDO = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
];

function cabecerasSeguridad({ produccion = IS_PROD } = {}) {
  const politica = produccion
    ? [...POLITICA_CONTENIDO, 'upgrade-insecure-requests'].join('; ')
    : POLITICA_CONTENIDO.join('; ');

  return function aplicarCabeceras(req, res, next) {
    res.setHeader('Content-Security-Policy', politica);
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (produccion) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (req.path.startsWith('/api/') && req.path !== '/api/catalogos') {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  };
}

module.exports = { cabecerasSeguridad, POLITICA_CONTENIDO };
