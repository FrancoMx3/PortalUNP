const test = require('node:test');
const assert = require('node:assert/strict');
const { crearServicioAdministracion, celdaCsv } = require('../server/services/adminService');
const ApplicationError = require('../server/models/applicationError');
const { permisosDe } = require('../server/security/permisos');

const USUARIOS = {
  director: { id: 1, rol: 'DIRECTOR' },
  verificador: { id: 2, rol: 'VERIFICADOR' },
  tesoreria: { id: 3, rol: 'TESORERIA' },
  ayuda: { id: 4, rol: 'MESA_AYUDA' }
};

function crearServicio(overrides = {}) {
  const registro = { verificaciones: [], emitidos: [], hashes: [] };
  const postulante = {
    id: 7, registroCompleto: 1, nombres: 'Ana', apellidos: 'Pérez', dni: '12345678', telefono: '912345678',
    email: 'aperez5678@alumnos.unp.edu.pe', estadoDocumentos: 'Pendiente', foto: 'f.png.enc'
  };
  const servicio = crearServicioAdministracion({
    usuarioDAO: { buscarCredenciales: async () => null, buscarPorId: async () => null },
    adminDAO: {
      buscarPostulante: async (id) => (id === 7 ? postulante : null),
      listarPostulantes: async () => ({ total: 1, filas: [{ id: 7, dni: '12345678' }] }),
      listarValidaciones: async () => [],
      buscarPago: async () => ({ referencia: 'TXN-1', monto: '400.00', estado: 'Validado' }),
      registrarVerificacion: async (...args) => { registro.verificaciones.push(args); return true; },
      restablecerContrasena: async (id, hash) => { registro.hashes.push(hash); return true; },
      exportarPostulantes: async () => [{ id: 7, apellidos: '=CMD()', nombres: 'Ana', dni: '12345678' }],
      resumen: async () => ({ registrados: 1, recaudado: 400 }),
      postulantesPorArea: async () => [],
      postulantesPorEscuela: async () => []
    },
    auditoriaDAO: { listarPorPostulante: async () => [], listar: async () => [] },
    ticketService: {
      emitir: async (id) => { registro.emitidos.push(id); return { codigo: '2027II-00007' }; },
      obtenerTicket: async () => null,
      ocupacionAulas: async () => []
    },
    almacenamiento: { leer: async () => Buffer.from('img'), tipo: () => 'png' },
    hasher: { compare: async () => false, hash: async (clave) => `hash-${clave}` },
    hashFalso: 'x',
    generarClave: () => 'Temporal23',
    ...overrides
  });
  return { servicio, registro };
}

test('cada rol tiene permisos distintos', () => {
  const conjuntos = Object.values(USUARIOS).map((u) => permisosDe(u.rol).sort().join(','));
  assert.equal(new Set(conjuntos).size, 4);
  assert.ok(permisosDe('DIRECTOR').includes('ver_auditoria'));
  assert.ok(!permisosDe('TESORERIA').includes('verificar_documentos'));
  assert.ok(!permisosDe('MESA_AYUDA').includes('ver_documentos'));
});

test('tesorería no puede aprobar documentos', async () => {
  const { servicio, registro } = crearServicio();
  await assert.rejects(
    servicio.verificarDocumentos(USUARIOS.tesoreria, 7, { resultado: 'Aprobado' }),
    (error) => error.status === 403
  );
  assert.equal(registro.verificaciones.length, 0);
});

test('mesa de ayuda ve el DNI enmascarado y el verificador lo ve completo', async () => {
  const { servicio } = crearServicio();
  const ayuda = await servicio.detallePostulante(USUARIOS.ayuda, 7);
  const verificador = await servicio.detallePostulante(USUARIOS.verificador, 7);
  assert.equal(ayuda.postulante.dni, '****5678');
  assert.equal(ayuda.postulante.telefono, null);
  assert.deepEqual(ayuda.documentos, []);
  assert.equal(verificador.postulante.dni, '12345678');
  assert.deepEqual(verificador.documentos, ['foto']);
  assert.deepEqual(verificador.pago, { estado: 'Validado' });
});

test('aprobar documentos registra quién verificó y emite el ticket', async () => {
  const { servicio, registro } = crearServicio();
  const resultado = await servicio.verificarDocumentos(USUARIOS.verificador, 7, { resultado: 'Aprobado' });
  assert.deepEqual(registro.verificaciones[0].slice(0, 3), [7, 2, 'Aprobado']);
  assert.deepEqual(registro.emitidos, [7]);
  assert.equal(resultado.ticket.codigo, '2027II-00007');
});

test('observar documentos exige una explicación para el postulante', async () => {
  const { servicio, registro } = crearServicio();
  await assert.rejects(
    servicio.verificarDocumentos(USUARIOS.verificador, 7, { resultado: 'Observado', observacion: 'mal' }),
    (error) => error.status === 400
  );
  await servicio.verificarDocumentos(USUARIOS.verificador, 7, {
    resultado: 'Observado', observacion: 'La foto del DNI está borrosa.'
  });
  assert.equal(registro.verificaciones[0][2], 'Observado');
  assert.equal(registro.emitidos.length, 0);
});

test('si no hay aforo, la aprobación se guarda y avisa que el ticket queda pendiente', async () => {
  const { servicio } = crearServicio({
    ticketService: { emitir: async () => { throw new ApplicationError(409, 'No hay aforo disponible en el Turno mañana.'); } }
  });
  const resultado = await servicio.verificarDocumentos(USUARIOS.director, 7, { resultado: 'Aprobado' });
  assert.equal(resultado.ticket, null);
  assert.match(resultado.avisoTicket, /aforo/);
});

test('mesa de ayuda restablece la contraseña con una clave temporal', async () => {
  const { servicio, registro } = crearServicio();
  const resultado = await servicio.restablecerContrasena(USUARIOS.ayuda, 7);
  assert.equal(resultado.temporal, 'Temporal23');
  assert.deepEqual(registro.hashes, ['hash-Temporal23']);
  await assert.rejects(servicio.restablecerContrasena(USUARIOS.verificador, 7), (e) => e.status === 403);
});

test('la exportación CSV neutraliza fórmulas y la recaudación solo la ve quien tiene ver_pagos', async () => {
  const { servicio } = crearServicio();
  const { csv } = await servicio.exportarCsv(USUARIOS.tesoreria);
  assert.match(csv, /'=CMD\(\)/);
  assert.match(csv, /\*\*\*\*5678/);
  assert.equal(celdaCsv('+1'), "'+1");
  const reporte = await servicio.reportes(USUARIOS.tesoreria);
  assert.equal(reporte.resumen.recaudado, 400);
  await assert.rejects(servicio.exportarCsv(USUARIOS.verificador), (e) => e.status === 403);
});

test('el inicio de sesión del personal responde igual si el correo no existe', async () => {
  const { servicio } = crearServicio();
  await assert.rejects(servicio.iniciarSesion('nadie@unp.edu.pe', 'x'), (e) => e.status === 401 && e.message === 'Correo o contraseña incorrectos.');
});

test('la institución consulta estadísticas y carece de acceso a fichas, exportación y cambios', async () => {
  const { servicio } = crearServicio();
  const usuario = { rol: 'INSTITUCION' };
  assert.deepEqual(permisosDe(usuario.rol), ['ver_reportes']);
  assert.equal((await servicio.reportes(usuario)).resumen.recaudado, undefined);
  for (const operacion of [servicio.listarPostulantes(usuario, {}), servicio.exportarCsv(usuario),
    servicio.verificarDocumentos(usuario, 7, { resultado: 'Aprobado' })]) {
    await assert.rejects(operacion, { status: 403 });
  }
});

test('reportes y CSV rechazan fechas inexistentes, duplicadas e intervalos invertidos', async () => {
  const { servicio } = crearServicio();
  for (const rango of [{ desde: '2026-02-29' }, { hasta: 'texto' }, { desde: ['2026-01-01'] },
    { desde: '2026-06-03', hasta: '2026-06-02' }]) {
    await assert.rejects(servicio.reportes(USUARIOS.director, rango), { status: 400 });
    await assert.rejects(servicio.exportarCsv(USUARIOS.director, rango), { status: 400 });
  }
  await servicio.reportes(USUARIOS.director, { desde: '2028-02-29', hasta: '2028-02-29' });
});
