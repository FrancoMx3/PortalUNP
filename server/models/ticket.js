const crypto = require('crypto');

function firmarCodigo(codigo, clave) {
  return crypto.createHmac('sha256', clave).update(String(codigo)).digest('hex').slice(0, 16);
}

function firmaValida(codigo, firma, clave) {
  if (!/^[0-9a-f]{16}$/.test(String(firma || ''))) return false;
  const esperada = Buffer.from(firmarCodigo(codigo, clave));
  return crypto.timingSafeEqual(esperada, Buffer.from(String(firma)));
}

function urlVerificacion(baseUrl, codigo, firma) {
  return `${baseUrl}/verificar.html?c=${encodeURIComponent(codigo)}&f=${firma}`;
}

// Iniciales de cada palabra: «Ana Lucía» → «A. L.»
function iniciales(texto) {
  return String(texto || '').trim().split(/\s+/).filter(Boolean).map((p) => `${p[0].toUpperCase()}.`).join(' ');
}

function primerAsientoLibre(ocupados, aforo) {
  const usados = new Set(ocupados.map(Number));
  for (let asiento = 1; asiento <= aforo; asiento += 1) {
    if (!usados.has(asiento)) return asiento;
  }
  return null;
}

module.exports = { firmarCodigo, firmaValida, urlVerificacion, iniciales, primerAsientoLibre };
