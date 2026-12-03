const { load } = require('cheerio/slim');
const ApplicationError = require('../models/applicationError');
const { logger } = require('./logger');

const url = 'https://eldni.com/pe/buscar-datos-por-dni';

async function consultarIdentidad(dni, solicitar = fetch, registrar = logger()) {
  if (typeof dni !== 'string' || !/^\d{8}$/.test(dni)) {
    throw new ApplicationError(400, 'El DNI debe tener exactamente ocho dígitos.');
  }
  const opciones = { signal: AbortSignal.timeout(15000), redirect: 'error' };
  let etapa = 'cargar_formulario';
  let estadoHttp = null;
  let respuestaCabeceras = {};
  const inicioTiempo = Date.now();
  try {
    const cabeceras = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'es-PE,es;q=0.9,en;q=0.7'
    };
    const inicio = await solicitar(url, { ...opciones, headers: cabeceras });
    estadoHttp = inicio.status;
    respuestaCabeceras = {
      servidor: inicio.headers.get('server'),
      cloudflareRay: inicio.headers.get('cf-ray'),
      tipoContenido: inicio.headers.get('content-type')
    };
    if (!inicio.ok) throw new Error('PROVEEDOR_HTTP_' + inicio.status);
    const formulario = load(await inicio.text());
    const token = formulario('#buscar-datos-por-dni input[name="_token"]').val();
    if (!token) throw new Error('TOKEN_NO_ENCONTRADO');
    const cookie = inicio.headers.getSetCookie().map(valor => valor.split(';')[0]).join('; ');
    if (!cookie) throw new Error('COOKIE_NO_ENCONTRADA');
    const cuerpo = new FormData();
    cuerpo.set('dni', dni);
    cuerpo.set('_token', token);
    etapa = 'enviar_consulta';
    const respuesta = await solicitar(url, { ...opciones, method: 'POST',
      headers: { ...cabeceras, Cookie: cookie, Referer: url, Origin: 'https://eldni.com' }, body: cuerpo });
    estadoHttp = respuesta.status;
    respuestaCabeceras = {
      servidor: respuesta.headers.get('server'),
      cloudflareRay: respuesta.headers.get('cf-ray'),
      tipoContenido: respuesta.headers.get('content-type')
    };
    if (!respuesta.ok) throw new Error('PROVEEDOR_HTTP_' + respuesta.status);
    etapa = 'leer_resultado';
    const html = await respuesta.text();
    const datos = load(html);
    if (!datos('#dni2').length) {
      throw new Error(/captcha|cloudflare|access denied|verify you are human/i.test(html)
        ? 'PROVEEDOR_RECHAZO_AUTOMATIZACION'
        : 'ESTRUCTURA_RESULTADO_CAMBIO');
    }
    if (!datos('#dni2').val()) throw new ApplicationError(404, 'ElDNI no encontró datos para ese número.');
    const nombres = String(datos('#nombres').val() || '').trim();
    const apellidos = ['#apellidop', '#apellidom'].map(id => datos(id).val()).filter(Boolean).join(' ').trim();
    if (datos('#dni2').val() !== dni || !nombres || !apellidos) throw new Error('RESULTADO_INCOMPLETO');
    return { dni, nombres, apellidos };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    registrar.warn('CONSULTA_DNI_FALLIDA', {
      tipo: 'integracion_externa',
      proveedor: 'eldni.com',
      etapa,
      estadoHttp,
      ...respuestaCabeceras,
      codigo: error.cause && error.cause.code,
      motivo: error.message,
      duracionMs: Date.now() - inicioTiempo
    });
    throw new ApplicationError(503, 'No se pudo consultar ElDNI. Intenta nuevamente en unos minutos.');
  }
}
module.exports = consultarIdentidad;
