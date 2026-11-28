// Registra cada solicitud a la API con su estado y duración. No guarda cuerpos ni parámetros
// de consulta para no escribir datos personales en los logs.
function registroSolicitudes(log) {
  return function registrar(req, res, next) {
    const inicio = process.hrtime.bigint();
    res.on('finish', () => {
      const esApi = req.originalUrl.startsWith('/api/');
      if (!esApi && res.statusCode < 400) return;
      const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
      const datos = {
        tipo: 'solicitud',
        metodo: req.method,
        ruta: req.originalUrl.split('?')[0],
        estado: res.statusCode,
        ms: Math.round(ms * 10) / 10,
        ip: req.ip
      };
      if (res.statusCode === 429) log.warn('LIMITE_EXCEDIDO', datos);
      else if (res.statusCode >= 500) log.error('ERROR_SERVIDOR', datos);
      else if (res.statusCode >= 400) log.warn('SOLICITUD_RECHAZADA', datos);
      else log.info('SOLICITUD', datos);
    });
    next();
  };
}

module.exports = registroSolicitudes;
