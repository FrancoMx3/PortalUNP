const fs = require('fs');
const path = require('path');

const NIVELES = { debug: 10, info: 20, warn: 30, error: 40 };

function dosDigitos(n) {
  return String(n).padStart(2, '0');
}

function fechaLocal(fecha) {
  return `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}`;
}

function percentil(valores, p) {
  if (!valores.length) return 0;
  const orden = valores.slice().sort((a, b) => a - b);
  return orden[Math.min(orden.length - 1, Math.ceil((p / 100) * orden.length) - 1)];
}

// Registra eventos en formato JSON (una línea por evento) en logs/portalunp-AAAA-MM-DD.log y en la consola.
// formato 'json' escribe en la consola la misma línea JSON (AWS la envía a CloudWatch Logs);
// formato 'texto' escribe un resumen legible. Guarda en memoria los últimos eventos y contadores
// para el panel de monitoreo (GET /api/admin/monitoreo).
function crearLogger({
  directorio, nivel = 'info', archivo = true, consola = true, formato = 'texto', capacidad = 300, reloj = () => new Date()
} = {}) {
  const minimo = NIVELES[nivel] || NIVELES.info;
  let diaActual = null;
  let flujo = null;
  const inicio = reloj();
  const recientes = [];
  const porNivel = { DEBUG: 0, INFO: 0, WARN: 0, ERROR: 0 };
  const porMensaje = {};
  const solicitudes = { total: 0, errores5xx: 0, rechazadas4xx: 0, duraciones: [] };

  function contar(registro) {
    porNivel[registro.nivel] = (porNivel[registro.nivel] || 0) + 1;
    porMensaje[registro.mensaje] = (porMensaje[registro.mensaje] || 0) + 1;
    recientes.push(registro);
    if (recientes.length > capacidad) recientes.shift();
    if (registro.tipo === 'solicitud') {
      solicitudes.total += 1;
      if (registro.estado >= 500) solicitudes.errores5xx += 1;
      else if (registro.estado >= 400) solicitudes.rechazadas4xx += 1;
      if (typeof registro.ms === 'number') {
        solicitudes.duraciones.push(registro.ms);
        if (solicitudes.duraciones.length > 1000) solicitudes.duraciones.shift();
      }
    }
  }

  function flujoDelDia(fecha) {
    const dia = fechaLocal(fecha);
    if (dia !== diaActual) {
      if (flujo) flujo.end();
      fs.mkdirSync(directorio, { recursive: true });
      flujo = fs.createWriteStream(path.join(directorio, `portalunp-${dia}.log`), { flags: 'a' });
      flujo.on('error', () => {});
      diaActual = dia;
    }
    return flujo;
  }

  function escribir(nivelEvento, mensaje, datos = {}) {
    if ((NIVELES[nivelEvento] || 0) < minimo) return;
    const fecha = reloj();
    const registro = { fecha: fecha.toISOString(), nivel: nivelEvento.toUpperCase(), mensaje, ...datos };
    contar(registro);
    if (archivo && directorio) flujoDelDia(fecha).write(`${JSON.stringify(registro)}\n`);
    if (consola && formato === 'json') {
      const linea = JSON.stringify(registro);
      if (nivelEvento === 'error') console.error(linea);
      else console.log(linea);
    } else if (consola) {
      const extra = Object.keys(datos).length ? ` ${JSON.stringify(datos)}` : '';
      const linea = `[${fechaLocal(fecha)} ${fecha.toTimeString().slice(0, 8)}] ${registro.nivel} ${mensaje}${extra}`;
      if (nivelEvento === 'error') console.error(linea);
      else if (nivelEvento === 'warn') console.warn(linea);
      else console.log(linea);
    }
    return registro;
  }

  return {
    debug: (mensaje, datos) => escribir('debug', mensaje, datos),
    info: (mensaje, datos) => escribir('info', mensaje, datos),
    warn: (mensaje, datos) => escribir('warn', mensaje, datos),
    error: (mensaje, datos) => escribir('error', mensaje, datos),
    evento(evento) {
      const { accion, actorTipo, actorId, postulanteId, detalle, ip } = evento;
      const nivelEvento = /FALLIDA|ANULADO|OBSERVADOS|BAJA_DOCUMENTAL/.test(accion) ? 'warn' : 'info';
      return escribir(nivelEvento, accion, { tipo: 'operacion', actorTipo, actorId, postulanteId, detalle, ip });
    },
    recientes({ limite = 100, nivel: filtro } = {}) {
      const lista = filtro ? recientes.filter((r) => r.nivel === String(filtro).toUpperCase()) : recientes;
      return lista.slice(-Math.max(1, Math.min(limite, capacidad))).reverse();
    },
    resumen() {
      const d = solicitudes.duraciones;
      const promedio = d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0;
      return {
        desde: inicio.toISOString(),
        eventosPorNivel: { ...porNivel },
        eventosPorTipo: { ...porMensaje },
        solicitudes: {
          total: solicitudes.total,
          rechazadas4xx: solicitudes.rechazadas4xx,
          errores5xx: solicitudes.errores5xx,
          promedioMs: Math.round(promedio * 10) / 10,
          p95Ms: percentil(d, 95),
          maximoMs: d.length ? Math.max(...d) : 0
        }
      };
    },
    cerrar() {
      const actual = flujo;
      flujo = null;
      diaActual = null;
      if (!actual) return Promise.resolve();
      return new Promise((resolve) => actual.end(resolve));
    }
  };
}

let predeterminado = null;

function logger() {
  if (!predeterminado) {
    const { LOG_DIR, LOG_NIVEL, LOG_FORMATO, IS_TEST } = require('../config');
    predeterminado = crearLogger({ directorio: LOG_DIR, nivel: LOG_NIVEL, formato: LOG_FORMATO, archivo: !IS_TEST, consola: !IS_TEST });
  }
  return predeterminado;
}

module.exports = { crearLogger, logger, NIVELES };
