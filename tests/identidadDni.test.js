const test = require('node:test');
const assert = require('node:assert/strict');
const consultar = require('../server/infrastructure/identidadDni');

const TOKEN = 'token-ficticio-para-pruebas';
const DNI = '00001234';

function respuesta(datos, status = 200) {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function registrador() {
  const eventos = [];
  return {
    eventos,
    info: (mensaje, datos) => eventos.push({ nivel: 'INFO', mensaje, ...datos }),
    warn: (mensaje, datos) => eventos.push({ nivel: 'WARN', mensaje, ...datos }),
    error: (mensaje, datos) => eventos.push({ nivel: 'ERROR', mensaje, ...datos })
  };
}

test('consulta RENIEC en Decolecta por GET y convierte su respuesta al formato del registro', async () => {
  const registro = registrador();
  const fetchApi = async (url, opciones) => {
    assert.equal(url, `https://api.decolecta.com/v1/reniec/dni?numero=${DNI}`);
    assert.equal(opciones.method, 'GET');
    assert.equal(opciones.redirect, 'error');
    assert.equal(opciones.headers.Accept, 'application/json');
    assert.equal(opciones.headers['Content-Type'], 'application/json');
    assert.equal(opciones.headers.Authorization, `Bearer ${TOKEN}`);
    assert.equal(opciones.body, undefined);
    assert.ok(opciones.signal);
    return respuesta({
      first_name: 'ANA MARÍA',
      first_last_name: 'PÉREZ',
      second_last_name: 'RÍOS',
      full_name: 'PÉREZ RÍOS ANA MARÍA',
      document_number: DNI
    });
  };

  assert.deepEqual(await consultar(DNI, fetchApi, registro, TOKEN), {
    dni: DNI,
    nombres: 'ANA MARÍA',
    apellidos: 'PÉREZ RÍOS',
    origen: 'decolecta.com'
  });
  assert.equal(registro.eventos[0].mensaje, 'CONSULTA_DNI_OK');
  assert.equal(registro.eventos[0].proveedor, 'decolecta.com');
  assert.equal(JSON.stringify(registro.eventos).includes(TOKEN), false);
  assert.equal(JSON.stringify(registro.eventos).includes(DNI), false);
});

test('rechaza DNI inválido antes de contactar al proveedor', async () => {
  await assert.rejects(consultar('123', () => assert.fail('No debe llamar a la API'), registrador(), TOKEN), {
    status: 400
  });
});

test('permite ingreso manual cuando Decolecta responde que el DNI no tiene datos', async () => {
  const registro = registrador();
  await assert.rejects(
    consultar(DNI, async () => new Response(null, { status: 404 }), registro, TOKEN),
    (error) => error.status === 404
      && error.details.permitirIngresoManual === true
      && error.details.codigo === 'NO_ENCONTRADO'
  );
  assert.equal(registro.eventos[0].mensaje, 'CONSULTA_DNI_SIN_RESULTADO');
  assert.equal(JSON.stringify(registro.eventos).includes(DNI), false);
});

test('permite ingreso manual cuando falla la solicitud o la autorización del proveedor', async () => {
  const registro = registrador();
  await assert.rejects(
    consultar(DNI, async () => respuesta({ error: 'Unauthorized' }, 401), registro, TOKEN),
    (error) => error.status === 503
      && error.details.permitirIngresoManual === true
      && error.details.codigo === 'PROVEEDOR_NO_DISPONIBLE'
  );
  assert.equal(registro.eventos[0].mensaje, 'CONSULTA_DNI_FALLIDA');
  assert.equal(JSON.stringify(registro.eventos).includes(TOKEN), false);
  assert.equal(JSON.stringify(registro.eventos).includes(DNI), false);
});

test('si falta el token no hace una petición externa y deja disponible el modo manual', async () => {
  const registro = registrador();
  await assert.rejects(
    consultar(DNI, () => assert.fail('No debe llamar a la API'), registro, ''),
    (error) => error.status === 503 && error.details.permitirIngresoManual === true
  );
  assert.equal(registro.eventos[0].mensaje, 'CONSULTA_DNI_NO_CONFIGURADA');
});

test('no acepta un documento distinto ni nombres incompletos en una respuesta exitosa', async () => {
  const fetchApi = async () => respuesta({
    first_name: 'ANA',
    first_last_name: 'PÉREZ',
    second_last_name: 'RÍOS',
    document_number: '00009999'
  });

  await assert.rejects(
    consultar(DNI, fetchApi, registrador(), TOKEN),
    (error) => error.status === 503 && error.details.codigo === 'RESPUESTA_INCOMPLETA'
  );
});
