function crearServicioSalud({ comprobarBD, version, reloj = () => Date.now() }) {
  const inicio = reloj();
  return {
    async estado() {
      const antes = reloj();
      let bd;
      try {
        await comprobarBD();
        bd = { estado: 'ok', ms: reloj() - antes };
      } catch (error) {
        bd = { estado: 'error', detalle: error.code || 'sin conexión' };
      }
      const memoria = process.memoryUsage();
      return {
        estado: bd.estado === 'ok' ? 'ok' : 'degradado',
        version,
        bd,
        tiempoActivoS: Math.round((reloj() - inicio) / 1000),
        memoriaMB: Math.round((memoria.rss / 1024 / 1024) * 10) / 10,
        fecha: new Date(reloj()).toISOString()
      };
    }
  };
}

module.exports = crearServicioSalud;
