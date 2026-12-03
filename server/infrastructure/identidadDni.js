const { load } = require('cheerio/slim');
const ApplicationError = require('../models/applicationError');

const url = 'https://eldni.com/pe/buscar-datos-por-dni';

async function consultarIdentidad(dni, solicitar = fetch) {
  if (typeof dni !== 'string' || !/^\d{8}$/.test(dni)) {
    throw new ApplicationError(400, 'El DNI debe tener exactamente ocho dígitos.');
  }
  const opciones = { signal: AbortSignal.timeout(10000), redirect: 'error' };
  try {
    const inicio = await solicitar(url, opciones);
    if (!inicio.ok) throw new Error();
    const formulario = load(await inicio.text());
    const token = formulario('#buscar-datos-por-dni input[name="_token"]').val();
    if (!token) throw new Error();
    const cookie = inicio.headers.getSetCookie().map(valor => valor.split(';')[0]).join('; ');
    const cuerpo = new FormData();
    cuerpo.set('dni', dni);
    cuerpo.set('_token', token);
    const respuesta = await solicitar(url, { ...opciones, method: 'POST',
      headers: { Cookie: cookie, Referer: url }, body: cuerpo });
    if (!respuesta.ok) throw new Error();
    const datos = load(await respuesta.text());
    if (!datos('#dni2').length) throw new Error();
    if (!datos('#dni2').val()) throw new ApplicationError(404, 'ElDNI no encontró datos para ese número.');
    const nombres = String(datos('#nombres').val() || '').trim();
    const apellidos = ['#apellidop', '#apellidom'].map(id => datos(id).val()).filter(Boolean).join(' ').trim();
    if (datos('#dni2').val() !== dni || !nombres || !apellidos) throw new Error();
    return { dni, nombres, apellidos };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    throw new ApplicationError(503, 'No se pudo consultar ElDNI. Intenta nuevamente en unos minutos.');
  }
}
module.exports = consultarIdentidad;
