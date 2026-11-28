const fs = require('fs');
const path = require('path');

const NIVELES = { debug: 10, info: 20, warn: 30, error: 40 };

function dosDigitos(n) {
  return String(n).padStart(2, '0');
}

function fechaLocal(fecha) {
  return `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}`;
}

// Registra eventos en formato JSON (una línea por evento) en logs/portalunp-AAAA-MM-DD.log
// y un resumen legible en la consola.
function crearLogger({ directorio, nivel = 'info', archivo = true, consola = true, reloj = () => new Date() } = {}) {
  const minimo = NIVELES[nivel] || NIVELES.info;
  let diaActual = null;
  let flujo = null;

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
    if (archivo && directorio) flujoDelDia(fecha).write(`${JSON.stringify(registro)}\n`);
    if (consola) {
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
      const nivelEvento = /FALLIDA|ANULADO|OBSERVADOS/.test(accion) ? 'warn' : 'info';
      return escribir(nivelEvento, accion, { tipo: 'operacion', actorTipo, actorId, postulanteId, detalle, ip });
    },
    cerrar() {
      if (flujo) flujo.end();
      flujo = null;
      diaActual = null;
    }
  };
}

let predeterminado = null;

function logger() {
  if (!predeterminado) {
    const { LOG_DIR, LOG_NIVEL, IS_TEST } = require('../config');
    predeterminado = crearLogger({ directorio: LOG_DIR, nivel: LOG_NIVEL, archivo: !IS_TEST, consola: !IS_TEST });
  }
  return predeterminado;
}

module.exports = { crearLogger, logger, NIVELES };
