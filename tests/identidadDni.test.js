const test = require('node:test');
const assert = require('node:assert/strict');
const consultar = require('../server/infrastructure/identidadDni');

function proveedor(campos) {
  return async (_url, opciones) => {
    if (!opciones.method) {
      assert.match(opciones.headers['User-Agent'], /^Mozilla\/5\.0/);
      assert.match(opciones.headers.Accept, /text\/html/);
      return new Response('<form id="buscar-datos-por-dni"><input name="_token" value="prueba"></form>',
        { headers: [
          ['Set-Cookie', 'sesion=ensayo; Path=/; Secure'],
          ['Set-Cookie', 'preferencia=es; Path=/; Secure']
        ] });
    }
    assert.equal(opciones.headers.Cookie, 'sesion=ensayo; preferencia=es');
    assert.equal(opciones.headers.Origin, 'https://eldni.com');
    assert.equal(opciones.headers.Referer, 'https://eldni.com/pe/buscar-datos-por-dni');
    assert.equal(opciones.body.get('_token'), 'prueba');
    assert.equal(opciones.body.get('dni'), '00001234');
    return new Response(Object.entries(campos).map(([k, v]) => '<input id="' + k + '" value="' + v + '">').join(''));
  };
}

test('conserva los ceros del DNI, los dos apellidos y los caracteres del proveedor', async () => {
  const campos = { dni2: '00001234', nombres: 'ANA MARÍA', apellidop: 'DEL RÍO', apellidom: 'MUÑOZ' };
  assert.deepEqual(await consultar(campos.dni2, proveedor(campos)), {
    dni: '00001234', nombres: 'ANA MARÍA', apellidos: 'DEL RÍO MUÑOZ'
  });
});

test('rechaza formato inválido, persona ausente, respuesta cruzada y caída del proveedor', async () => {
  await assert.rejects(consultar('123', () => assert.fail()), { status: 400 });
  await assert.rejects(consultar('00001234', proveedor({ dni2: '' })), { status: 404 });
  await assert.rejects(consultar('00001234', proveedor({ dni2: '00009999', nombres: 'Ana', apellidop: 'Pérez' })), { status: 503 });
  await assert.rejects(consultar('00001234', async () => { throw Error(); }), { status: 503 });
});

test('informa que el proveedor rechazó la petición automática sin guardar datos personales en el log', async () => {
  let diagnostico;
  const registrar = { warn: (_mensaje, datos) => { diagnostico = datos; } };
  const fetchProveedor = async (_url, opciones) => {
    if (!opciones.method) {
      return new Response('<form id="buscar-datos-por-dni"><input name="_token" value="privado"></form>',
        { headers: { 'Set-Cookie': 'sesion=privada; Path=/' } });
    }
    return new Response('<html><title>Verify you are human</title></html>');
  };

  await assert.rejects(consultar('00001234', fetchProveedor, registrar), {
    status: 503,
    message: 'No se pudo consultar ElDNI. Intenta nuevamente en unos minutos.'
  });
  assert.equal(diagnostico.etapa, 'leer_resultado');
  assert.equal(diagnostico.motivo, 'PROVEEDOR_RECHAZO_AUTOMATIZACION');
  assert.equal(JSON.stringify(diagnostico).includes('00001234'), false);
  assert.equal(JSON.stringify(diagnostico).includes('privada'), false);
});

test('identifica un HTTP 404 al cargar el formulario y captura metadatos de Cloudflare', async () => {
  let diagnostico;
  const registrar = { warn: (_mensaje, datos) => { diagnostico = datos; } };
  const respuesta = new Response('Not found', {
    status: 404,
    headers: { server: 'cloudflare', 'cf-ray': 'ensayo-TEST', 'content-type': 'text/html' }
  });

  await assert.rejects(consultar('00001234', async () => respuesta, registrar), { status: 503 });
  assert.equal(diagnostico.etapa, 'cargar_formulario');
  assert.equal(diagnostico.estadoHttp, 404);
  assert.equal(diagnostico.motivo, 'PROVEEDOR_HTTP_404');
  assert.equal(diagnostico.servidor, 'cloudflare');
  assert.equal(diagnostico.cloudflareRay, 'ensayo-TEST');
});
