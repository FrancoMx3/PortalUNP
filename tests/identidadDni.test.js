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

test('consulta la API REST desde el servidor y separa nombres y apellidos', async () => {
  const registro = registrador();
  const fetchApi = async (url, opciones) => {
    assert.equal(url, 'https://api.apiperu.dev/dni');
    assert.equal(opciones.method, 'POST');
    assert.equal(opciones.redirect, 'error');
    assert.equal(opciones.headers.Accept, 'application/json');
    assert.equal(opciones.headers['Content-Type'], 'application/json');
    assert.equal(opciones.headers.Authorization, `Bearer ${TOKEN}`);
    assert.deepEqual(JSON.parse(opciones.body), { dni: DNI });
    assert.ok(opciones.signal);
    return respuesta({
      success: true,
      code: 'found',
      data: {
        numero: DNI,
        nombres: 'ANA MARÍA',
        apellido_paterno: 'DEL RÍO',
        apellido_materno: 'MUÑOZ'
      }
    });
  };

  assert.deepEqual(await consultar(DNI, fetchApi, registro, TOKEN), {
    dni: DNI,
    nombres: 'ANA MARÍA',
    apellidos: 'DEL RÍO MUÑOZ',
    origen: 'apiperu.dev'
  });
  assert.equal(registro.eventos[0].mensaje, 'CONSULTA_DNI_OK');
  assert.equal(JSON.stringify(registro.eventos).includes(TOKEN), false);
  assert.equal(JSON.stringify(registro.eventos).includes(DNI), false);
});

test('rechaza DNI inválido antes de contactar al proveedor', async () => {
  await assert.rejects(consultar('123', () => assert.fail('No debe llamar a la API'), registrador(), TOKEN), {
    status: 400
  });
});

test('permite el ingreso manual cuando el proveedor informa que no hay datos', async () => {
  const registro = registrador();
  await assert.rejects(
    consultar(DNI, async () => respuesta({
      success: false,
      code: 'document_not_found',
      retryable: false,
      message: 'DNI no encontrado'
    }, 404), registro, TOKEN),
    (error) => error.status === 404
      && error.details.permitirIngresoManual === true
      && error.details.codigo === 'NO_ENCONTRADO'
  );
  assert.equal(registro.eventos[0].mensaje, 'CONSULTA_DNI_SIN_RESULTADO');
  assert.equal(JSON.stringify(registro.eventos).includes(DNI), false);
});

test('no confunde un 404 de ruta o formato con la ausencia del DNI', async () => {
  await assert.rejects(
    consultar(DNI, async () => respuesta({ success: false, code: 'route_not_found' }, 404), registrador(), TOKEN),
    (error) => error.status === 503 && error.details.codigo === 'PROVEEDOR_NO_DISPONIBLE'
  );
});

test('deja continuar manualmente ante caídas del proveedor sin guardar datos de identidad', async () => {
  const registro = registrador();
  await assert.rejects(
    consultar(DNI, async () => respuesta({
      success: false,
      code: 'upstream_unavailable',
      message: 'Error de conexión'
    }, 503), registro, TOKEN),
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

test('no acepta números o nombres incompletos de una respuesta exitosa', async () => {
  const fetchApi = async () => respuesta({
    success: true,
    code: 'found',
    data: { numero: '00009999', nombres: 'ANA', apellido_paterno: 'PÉREZ', apellido_materno: 'RÍOS' }
  });

  await assert.rejects(
    consultar(DNI, fetchApi, registrador(), TOKEN),
    (error) => error.status === 503 && error.details.codigo === 'RESPUESTA_INCOMPLETA'
  );
});
