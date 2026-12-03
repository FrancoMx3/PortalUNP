const ApplicationError = require('../models/applicationError');
const { logger } = require('./logger');

const URL_CONSULTA = 'https://api.apiperu.dev/dni';
const TIMEOUT_MS = 8000;

function errorConIngresoManual(status, codigo, mensaje) {
  return new ApplicationError(status, mensaje, { permitirIngresoManual: true, codigo });
}

async function consultarIdentidad(
  dni,
  solicitar = fetch,
  registrar = logger(),
  token = process.env.APIPERUDEV_TOKEN
) {
  if (typeof dni !== 'string' || !/^\d{8}$/.test(dni)) {
    throw new ApplicationError(400, 'El DNI debe tener exactamente ocho dígitos.');
  }

  const inicio = Date.now();
  let estadoHttp = null;
  let codigoProveedor = null;
  const logSeguro = (nivel, mensaje, etapa) => registrar[nivel](mensaje, {
    tipo: 'integracion_externa',
    proveedor: 'apiperu.dev',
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
    respuesta = await solicitar(URL_CONSULTA, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token.trim()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ dni })
    });
    estadoHttp = respuesta.status;
  } catch (error) {
    logSeguro('warn', 'CONSULTA_DNI_FALLIDA', 'solicitud');
    throw errorConIngresoManual(503, 'PROVEEDOR_NO_DISPONIBLE',
      'El servicio de consulta no respondió. Ingresa los nombres como figuran en el DNI.');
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

  if (codigoProveedor === 'document_not_found') {
    logSeguro('info', 'CONSULTA_DNI_SIN_RESULTADO', 'consulta');
    throw errorConIngresoManual(404, 'NO_ENCONTRADO',
      'No se encontraron datos para este DNI. Escribe tus nombres y apellidos tal como aparecen en el documento.');
  }

  if (!respuesta.ok || cuerpo?.success !== true || codigoProveedor !== 'found') {
    logSeguro('warn', 'CONSULTA_DNI_FALLIDA', 'consulta');
    throw errorConIngresoManual(503, 'PROVEEDOR_NO_DISPONIBLE',
      'No se pudo recuperar la identidad automáticamente. Ingresa los nombres como figuran en el DNI.');
  }

  const datos = cuerpo.data || {};
  const nombres = String(datos.nombres || '').trim().replace(/\s+/g, ' ');
  const apellidoPaterno = String(datos.apellido_paterno || '').trim();
  const apellidoMaterno = String(datos.apellido_materno || '').trim();
  const numero = String(datos.numero || '');
  const apellidos = [apellidoPaterno, apellidoMaterno].filter(Boolean).join(' ').replace(/\s+/g, ' ');

  if (numero !== dni || !nombres || !apellidoPaterno || !apellidoMaterno) {
    logSeguro('warn', 'CONSULTA_DNI_RESPUESTA_INCOMPLETA', 'validar_respuesta');
    throw errorConIngresoManual(503, 'RESPUESTA_INCOMPLETA',
      'No se pudo recuperar la identidad automáticamente. Ingresa los nombres como figuran en el DNI.');
  }

  logSeguro('info', 'CONSULTA_DNI_OK', 'consulta');
  return { dni, nombres, apellidos, origen: 'apiperu.dev' };
}

module.exports = consultarIdentidad;
