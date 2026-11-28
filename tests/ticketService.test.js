const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const crearServicioTicket = require('../server/services/ticketService');
const { primerAsientoLibre, firmarCodigo } = require('../server/models/ticket');
const QR = require('../server/views/qr');

const CLAVE = crypto.randomBytes(32);
const FILA = {
  codigo: '2027II-00007', turno: 'Turno mañana', fechaExamen: '2027-03-21', horaApertura: '07:00', horaCierre: '08:30',
  horaInicio: '09:00', horaFin: '11:30', aula: 'IND-101', pabellon: 'Pabellón de Ingeniería Industrial', piso: 1,
  puerta: 'Puerta 1 · Principal', asiento: 3, emitidoEn: '2026-11-28 10:00', nombres: 'Ana Lucía', apellidos: 'Pérez Ruiz',
  dni: '12345678', escuela: 'Ingeniería Informática', areaCodigo: 'A', area: 'Ingenierías y Ciencias'
};

function crearServicio(resultadoEmision = { ok: true }) {
  const llamadas = [];
  const servicio = crearServicioTicket({
    ticketDAO: {
      emitir: async (...args) => { llamadas.push(args); return resultadoEmision; },
      buscarPorPostulante: async () => FILA,
      buscarPorCodigo: async (codigo) => (codigo === FILA.codigo ? FILA : null),
      anular: async () => true,
      ocupacion: async () => []
    },
    clave: CLAVE,
    baseUrl: 'https://portal.example',
    proceso: '2027II',
    convocatoria: 'Admisión 2027-II',
    sede: 'Ciudad Universitaria UNP'
  });
  return { servicio, llamadas };
}

test('emite el ticket con código de postulante, aula, asiento y URL firmada para el QR', async () => {
  const { servicio, llamadas } = crearServicio();
  const ticket = await servicio.emitir(7, 2);
  assert.deepEqual(llamadas[0], [7, '2027II-00007', 2]);
  assert.equal(ticket.codigo, '2027II-00007');
  assert.equal(ticket.aula, 'IND-101');
  assert.equal(ticket.asiento, 3);
  assert.equal(ticket.urlVerificacion, `https://portal.example/verificar.html?c=2027II-00007&f=${firmarCodigo('2027II-00007', CLAVE)}`);
});

test('no emite si el turno no tiene aforo', async () => {
  const { servicio } = crearServicio({ error: 'SIN_AFORO', turno: 'Turno tarde' });
  await assert.rejects(servicio.emitir(7, 2), (e) => e.status === 409 && /aforo/.test(e.message));
});

test('la verificación pública acepta solo QR con firma válida y muestra datos mínimos', async () => {
  const { servicio } = crearServicio();
  const firma = firmarCodigo('2027II-00007', CLAVE);
  const valido = await servicio.verificar('2027II-00007', firma);
  assert.equal(valido.valido, true);
  assert.equal(valido.dni, '****5678');
  assert.equal(valido.postulante, 'A. L. Pérez');
  assert.equal(JSON.stringify(valido).includes('12345678'), false);

  const alterado = await servicio.verificar('2027II-00008', firma);
  assert.equal(alterado.valido, false);
  const sinFirma = await servicio.verificar('2027II-00007', 'abc');
  assert.equal(sinFirma.valido, false);
});

test('asigna el primer asiento libre y respeta el aforo', () => {
  assert.equal(primerAsientoLibre([], 35), 1);
  assert.equal(primerAsientoLibre([1, 2, 4], 35), 3);
  assert.equal(primerAsientoLibre([1, 2, 3], 3), null);
});

test('genera un QR válido para la URL de verificación', () => {
  const qr = QR.generar('https://portal.example/verificar.html?c=2027II-00007&f=0123456789abcdef');
  const lado = qr.matriz.length;
  assert.equal(lado, qr.version * 4 + 17);
  for (const [x, y] of [[0, 0], [lado - 7, 0], [0, lado - 7]]) {
    assert.equal(qr.matriz[y][x], true);
    assert.equal(qr.matriz[y + 3][x + 3], true);
    assert.equal(qr.matriz[y + 1][x + 1], false);
  }
  assert.match(QR.svg('UNP'), /^<svg[^>]+viewBox="0 0 29 29"/);
});
