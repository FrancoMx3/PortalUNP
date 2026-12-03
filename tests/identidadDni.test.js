const test = require('node:test');
const assert = require('node:assert/strict');
const consultar = require('../server/infrastructure/identidadDni');

function proveedor(campos) {
  return async (_url, opciones) => {
    if (!opciones.method) {
      return new Response('<form id="buscar-datos-por-dni"><input name="_token" value="prueba"></form>',
        { headers: { 'Set-Cookie': 'sesion=ensayo; Path=/; Secure' } });
    }
    assert.equal(opciones.headers.Cookie, 'sesion=ensayo');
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
