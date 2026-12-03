const ApplicationError = require('../models/applicationError');
const { logger } = require('./logger');

const URL_CONSULTA = 'https://api.decolecta.com/v1/reniec/dni';
const TIMEOUT_MS = 8000;

function errorConIngresoManual(status, codigo, mensaje) {
  return new ApplicationError(status, mensaje, { permitirIngresoManual: true, codigo });
}

async function consultarIdentidad(
  dni,
  solicitar = fetch,
  registrar = logger(),
  token = process.env.DECOLECTA_TOKEN
) {
  if (typeof dni !== 'string' || !/^\d{8}$/.test(dni)) {
    throw new ApplicationError(400, 'El DNI debe tener exactamente ocho dígitos.');
  }

  const inicio = Date.now();
  let estadoHttp = null;
  let codigoProveedor = null;
  const logSeguro = (nivel, mensaje, etapa) => registrar[nivel](mensaje, {
    tipo: 'integracion_externa',
    proveedor: 'decolecta.com',
    etapa,
    estadoHttp,
    codigoProveedor,
    duracionMs: Date.now() - inicio
  });

  if (typeof token !== 'string' || !token.trim()) {
    logSeguro('error', 'CONSULTA_DNI_NO_CONFIGURADA', 'configuracion');
    throw errorConIngresoManual(503, 'PROVEEDOR_NO_CONFIGURADO',
      'No se pudo recuperar la identidad automáticamente. Ingresa los nombres como figuran en el DNI.');
  }

  let respuesta;
  try {
    const url = `${URL_CONSULTA}?numero=${encodeURIComponent(dni)}`;
    respuesta = await solicitar(url, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token.trim()}`
      }
    });
    estadoHttp = respuesta.status;
  } catch {
    logSeguro('warn', 'CONSULTA_DNI_FALLIDA', 'solicitud');
    throw errorConIngresoManual(503, 'PROVEEDOR_NO_DISPONIBLE',
      'El servicio de consulta no respondió. Ingresa los nombres como figuran en el DNI.');
  }

  if (respuesta.status === 404) {
    logSeguro('info', 'CONSULTA_DNI_SIN_RESULTADO', 'consulta');
    throw errorConIngresoManual(404, 'NO_ENCONTRADO',
      'No se encontraron datos para este DNI. Escribe tus nombres y apellidos tal como aparecen en el documento.');
  }

  let cuerpo;
  try {
    cuerpo = await respuesta.json();
    codigoProveedor = typeof cuerpo?.code === 'string' ? cuerpo.code : null;
  } catch {
    logSeguro('warn', 'CONSULTA_DNI_RESPUESTA_INVALIDA', 'leer_respuesta');
    throw errorConIngresoManual(503, 'RESPUESTA_INVALIDA',
      'No se pudo recuperar la identidad. Ingresa los nombres como figuran en el DNI.');
  }

  if (!respuesta.ok) {
    logSeguro('warn', 'CONSULTA_DNI_FALLIDA', 'consulta');
    throw errorConIngresoManual(503, 'PROVEEDOR_NO_DISPONIBLE',
      'No se pudo recuperar la identidad automáticamente. Ingresa los nombres como figuran en el DNI.');
  }

  const nombres = String(cuerpo.first_name || '').trim().replace(/\s+/g, ' ');
  const apellidoPaterno = String(cuerpo.first_last_name || '').trim();
  const apellidoMaterno = String(cuerpo.second_last_name || '').trim();
  const numero = String(cuerpo.document_number || '');
  const apellidos = [apellidoPaterno, apellidoMaterno].filter(Boolean).join(' ').replace(/\s+/g, ' ');

  if (numero !== dni || !nombres || !apellidoPaterno || !apellidoMaterno) {
    logSeguro('warn', 'CONSULTA_DNI_RESPUESTA_INCOMPLETA', 'validar_respuesta');
    throw errorConIngresoManual(503, 'RESPUESTA_INCOMPLETA',
      'No se pudo recuperar la identidad automáticamente. Ingresa los nombres como figuran en el DNI.');
  }

  logSeguro('info', 'CONSULTA_DNI_OK', 'consulta');
  return { dni, nombres, apellidos, origen: 'decolecta.com' };
}

module.exports = consultarIdentidad;
