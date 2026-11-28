const test = require('node:test');
const assert = require('node:assert/strict');
const crearServicioCatalogo = require('../server/services/catalogoService');

test('agrupa las escuelas por área con el turno que corresponde a cada área', async () => {
  const fila = (id, nombre, area, turno) => ({
    id, nombre, facultad: 'Facultad', vacantes: 30,
    areaCodigo: area, area: `Área ${area}`, turnoCodigo: turno, turno: `Turno ${turno}`,
    fechaExamen: '2027-03-21', horaInicio: turno === 'M' ? '09:00' : '15:00'
  });
  const servicio = crearServicioCatalogo({
    catalogoDAO: { listarEscuelas: async () => [fila(101, 'Civil', 'A', 'M'), fila(103, 'Informática', 'A', 'M'), fila(201, 'Medicina', 'B', 'T')] }
  });
  const catalogo = await servicio.obtenerCatalogo();
  assert.equal(catalogo.convocatoria, 'Admisión 2027-II');
  assert.equal(catalogo.areas.length, 2);
  assert.deepEqual(catalogo.areas[0].escuelas.map((e) => e.id), [101, 103]);
  assert.equal(catalogo.areas[1].turno.codigo, 'T');
  assert.equal(catalogo.areas[1].turno.horaInicio, '15:00');
});
