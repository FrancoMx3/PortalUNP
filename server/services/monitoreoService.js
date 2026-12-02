// Reúne en una sola respuesta lo que el personal necesita para vigilar el sistema:
// salud (BD, memoria, tiempo activo), contadores de eventos y solicitudes, y los últimos eventos del log.
function crearServicioMonitoreo({ saludService, log, entorno = {} }) {
  const NIVELES_VALIDOS = ['INFO', 'WARN', 'ERROR'];
  return {
    async estado({ limite = 100, nivel } = {}) {
      const filtro = NIVELES_VALIDOS.includes(String(nivel || '').toUpperCase()) ? String(nivel).toUpperCase() : undefined;
      const tope = Math.max(1, Math.min(Number(limite) || 100, 300));
      return {
        salud: await saludService.estado(),
        entorno: { node: process.version, plataforma: `${process.platform}-${process.arch}`, ...entorno },
        resumen: log.resumen(),
        eventos: log.recientes({ limite: tope, nivel: filtro })
      };
    }
  };
}

module.exports = crearServicioMonitoreo;
