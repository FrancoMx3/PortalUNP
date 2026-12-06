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

test('la baja devuelve el pago y la recaudación solo cuenta los pagos vigentes', async () => {
  const bajas = [];
  const { servicio } = crearServicio({
    adminDAO: {
      darDeBaja: async (id, usuarioId) => {
        bajas.push([id, usuarioId]);
        return id === 7 ? { devolucion: { referencia: 'TXN-1', monto: 400 } } : null;
      },
      resumen: async () => ({ registrados: 1, pagos: 1, recaudado: 400, devoluciones: 1, devuelto: 400, pagosSinCompletar: 1, montoSinCompletar: 400 }),
      postulantesPorArea: async () => [],
      postulantesPorEscuela: async () => []
    }
  });
  await assert.rejects(servicio.darDeBaja(USUARIOS.tesoreria, 7), { status: 403 });
  assert.deepEqual(await servicio.darDeBaja(USUARIOS.verificador, '7'), { devolucion: { referencia: 'TXN-1', monto: 400 } });
  await assert.rejects(servicio.darDeBaja(USUARIOS.director, 8), { status: 409 });
  assert.deepEqual(bajas, [[7, 2], [8, 1]]);
  const tesoreria = (await servicio.reportes(USUARIOS.tesoreria)).resumen;
  assert.equal(tesoreria.recaudado, 400);
  assert.equal(tesoreria.devuelto, 400);
  const institucion = (await servicio.reportes({ rol: 'INSTITUCION' })).resumen;
  assert.equal(institucion.devoluciones, 1);
  assert.equal(institucion.devuelto, undefined);
  assert.equal(institucion.recaudado, undefined);
  assert.equal(institucion.pagosSinCompletar, 1);
  assert.equal(institucion.montoSinCompletar, undefined);
  assert.equal(tesoreria.montoSinCompletar, 400);
});

test('la baja y la devolución del pago se confirman en la misma transacción', async () => {
  const crearAdminDAO = require('../server/dao/adminDAO');
  function poolSimulado(reenvios) {
    const registro = { sentencias: [], confirmada: false };
    const conexion = {
      beginTransaction: async () => {},
      commit: async () => { registro.confirmada = true; },
      rollback: async () => {},
      release: () => {},
      execute: async (sql, valores) => {
        registro.sentencias.push({ sql: sql.replace(/\s+/g, ' ').trim(), valores });
        if (/FROM postulantes p/.test(sql)) return [[{ dni: '12345678', email: 'a@alumnos.unp.edu.pe', convocatoria: 'Admisión 2027-II', reenvios }]];
        if (/^\s*SELECT referencia/.test(sql)) return [[{ referencia: 'TXN-1', monto: '400.00' }]];
        return [{ affectedRows: 1 }];
      }
    };
    return { registro, pool: { getConnection: async () => conexion } };
  }
  const completo = poolSimulado(3);
  const resultado = await crearAdminDAO(completo.pool).darDeBaja(7, 2);
  assert.deepEqual(resultado, { devolucion: { referencia: 'TXN-1', monto: 400 } });
  assert.ok(completo.registro.confirmada);
  const devolucion = completo.registro.sentencias.find((s) => s.sql.startsWith('UPDATE pagos'));
  assert.match(devolucion.sql, /SET estado = 'Devuelto' WHERE postulante_id = \? AND estado = 'Validado'/);
  assert.deepEqual(devolucion.valores, [7]);

  const incompleto = poolSimulado(2);
  assert.equal(await crearAdminDAO(incompleto.pool).darDeBaja(7, 2), null);
  assert.equal(incompleto.registro.sentencias.some((s) => /^(UPDATE|INSERT)/.test(s.sql)), false);

});

test('la recaudación solo suma los pagos de postulantes inscritos y sin baja', async () => {
  const crearAdminDAO = require('../server/dao/adminDAO');
  let consulta = '';
  await crearAdminDAO({ query: async (sql) => { consulta = sql.replace(/\s+/g, ' '); return [[{}]]; } }).resumen();
  const inscrito = 'p.registro_completo = 1 AND p.email IS NOT NULL AND b.postulante_id IS NULL';
  assert.ok(consulta.includes(`SUM(CASE WHEN ${inscrito} AND pg.estado = 'Validado' THEN pg.monto END), 0) AS recaudado`));
  assert.ok(consulta.includes(`COUNT(CASE WHEN ${inscrito} AND pg.estado = 'Validado' THEN 1 END) AS pagos`));
  assert.match(consulta, /p\.registro_completo = 0 AND pg\.estado = 'Validado' THEN pg\.monto END\), 0\) AS montoSinCompletar/);
  assert.match(consulta, /b\.postulante_id IS NOT NULL OR pg\.estado = 'Devuelto'\) THEN pg\.monto END\), 0\) AS devuelto/);
  assert.match(consulta, /LEFT JOIN bajas_documentales b ON b\.postulante_id = p\.id/);
});

test('las migraciones del arranque agregan Devuelto, devuelven bajas anteriores y no se repiten', async () => {
  const { aplicarMigraciones } = require('../server/db/migraciones');
  const estado = { enum: "enum('Pendiente','Validado')", pendientes: 1, tabla: true, sentencias: [] };
  const db = {
    query: async (sql) => {
      if (/SHOW TABLES/.test(sql)) return [estado.tabla ? [{ t: 'bajas_documentales' }] : []];
      if (/SHOW COLUMNS/.test(sql)) return [[{ Type: estado.enum }]];
      if (/SELECT COUNT/.test(sql)) return [[{ n: estado.pendientes }]];
      estado.sentencias.push(sql);
      if (/ALTER TABLE pagos/.test(sql)) estado.enum = "enum('Pendiente','Validado','Devuelto')";
      if (/UPDATE pagos/.test(sql)) estado.pendientes = 0;
      return [{}];
    }
  };
  const avisos = [];
  assert.deepEqual(await aplicarMigraciones(db, (m) => avisos.push(m)), ['estado_devuelto_en_pagos', 'devolucion_de_bajas_anteriores']);
  assert.deepEqual(avisos, ['estado_devuelto_en_pagos', 'devolucion_de_bajas_anteriores']);
  assert.match(estado.sentencias[1], /SET pg\.estado = 'Devuelto' WHERE pg\.estado = 'Validado'/);
  assert.deepEqual(await aplicarMigraciones(db), []);
  estado.tabla = false;
  assert.deepEqual(await aplicarMigraciones(db), ['tabla_bajas_documentales']);
  assert.match(estado.sentencias.at(-1), /CREATE TABLE IF NOT EXISTS bajas_documentales/);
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
