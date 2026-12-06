// Se ejecuta en el esquema temporal del ensayo de recuperación.
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const crearPostulanteDAO = require('../server/dao/postulanteDAO');
const { inicializarBaseDatos } = require('../server/db/inicializar');
const { aplicarMigraciones } = require('../server/db/migraciones');

module.exports = async function verificarDocumentos(base, conn, cookieInstitucion, password) {
  async function pedir(ruta, metodo, cuerpo, cookie, estado) {
    const opciones = { method: metodo, headers: {} };
    if (cookie) opciones.headers.Cookie = cookie;
    if (cuerpo instanceof FormData) opciones.body = cuerpo;
    else if (cuerpo) {
      opciones.headers['Content-Type'] = 'application/json';
      opciones.body = JSON.stringify(cuerpo);
    }
    const res = await fetch(base + ruta, opciones);
    const datos = await res.json();
    const aceptados = Array.isArray(estado) ? estado : [estado];
    assert.ok(aceptados.includes(res.status), res.status + ' ' + metodo + ' ' + ruta + ': ' + JSON.stringify(datos.error));
    return { estado: res.status, datos, cookie: res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') };
  }
  function adjuntos(campos) {
    const form = new FormData();
    const contenido = Buffer.from([255, 216, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    for (const campo of campos) form.append(campo, new Blob([contenido], { type: 'image/jpeg' }), 'prueba.jpg');
    return form;
  }
  const responsable = 'revision@example.invalid';
  await conn.execute("INSERT INTO usuarios(nombres,apellidos,email,password_hash,rol,cargo) VALUES('Revisión','Ensayo',?,?,'VERIFICADOR','Admisión')",
    [responsable, await bcrypt.hash(password, 10)]);
  const personal = (await pedir('/admin/login', 'POST', { email: responsable, password }, null, 200)).cookie;
  // Un borrador que paga y no completa el registro no forma parte de la recaudación de inscritos.
  const { datos: idBorrador } = await pedir('/registro/dni', 'POST', { dni: '00000033' }, null, 200);
  const borrador33 = (await pedir('/registro/basico', 'POST', { dni: '00000033', comprobante: idBorrador.comprobante, emailPersonal: '00000033@example.invalid' }, null, 201)).cookie;
  await pedir('/registro/pago', 'POST', null, borrador33, 200);
  const cuadra = async () => {
    const r = await require('../server/dao/adminDAO')(conn).resumen();
    const [[{ inscritosConPago }]] = await conn.query(
      `SELECT COUNT(*) AS inscritosConPago FROM postulantes p JOIN pagos pg ON pg.postulante_id = p.id
        WHERE p.registro_completo = 1 AND p.email IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM bajas_documentales b WHERE b.postulante_id = p.id)`);
    assert.equal(Number(r.pagos), Number(inscritosConPago));
    assert.equal(Number(r.recaudado), 400 * Number(inscritosConPago));
    assert.ok(Number(r.pagosSinCompletar) >= 1);
    return r;
  };
  await cuadra();
  for (const baja of [true, false]) {
    const dni = baja ? '00000031' : '00000032';
    const emailPersonal = dni + '@example.invalid';
    const { datos: identidad } = await pedir('/registro/dni', 'POST', { dni }, null, 200);
    const alta = { dni, comprobante: identidad.comprobante, emailPersonal, nombres: 'Nombre ignorado' };
    const borrador = (await pedir('/registro/basico', 'POST', alta, null, 201)).cookie;
    const { datos: pago } = await pedir('/registro/pago', 'POST', null, borrador, 200);
    const form = adjuntos(['foto', 'dni_frente', 'dni_reverso']);
    form.append('escuela', '103');
    form.append('password', password);
    form.append('dni', '11111111');
    const { datos: { postulante: ficha }, cookie } = await pedir('/registro/completar', 'POST', form, borrador, 201);
    assert.equal(ficha.dni, dni);
    assert.equal(ficha.nombres, identidad.nombres);
    assert.equal(ficha.apellidos, identidad.apellidos);
    const ruta = '/admin/postulantes/' + ficha.id;
    const observar = { resultado: 'Observado', observacion: 'Reemplaza la imagen borrosa.' };
    await pedir(ruta, 'DELETE', null, cookieInstitucion, 403);
    for (let i = 1; i <= 3; i++) {
      await pedir(ruta, 'DELETE', null, personal, 409);
      await pedir(ruta + '/verificacion', 'POST', observar, personal, 200);
      await pedir(ruta + '/verificacion', 'POST', observar, personal, 409);
      if (i === 1) await pedir('/me/documentos', 'PUT', new FormData(), cookie, 400);
      const reenviar = () => pedir('/me/documentos', 'PUT', adjuntos(['foto']), cookie, [200, 409]);
      const respuestas = i === 2 ? await Promise.all([reenviar(), reenviar()]) : [await reenviar()];
      assert.equal(respuestas.filter(r => r.estado === 200).length, 1);
      assert.equal(Number(respuestas.find(r => r.estado === 200).datos.postulante.reenvios), i);
      await pedir('/me/documentos', 'PUT', adjuntos(['foto']), cookie, 409);
    }
    await pedir(ruta + '/verificacion', 'POST', observar, personal, 409);
    if (baja) {
      const dao = require('../server/dao/adminDAO')(conn);
      const antes = await dao.resumen();
      const { datos: resultadoBaja } = await pedir(ruta, 'DELETE', null, personal, 200);
      assert.deepEqual(resultadoBaja.devolucion, { referencia: pago.referencia, monto: 400 });
      const despues = await dao.resumen();
      assert.equal(Number(antes.recaudado) - Number(despues.recaudado), 400);
      assert.equal(Number(despues.pagos), Number(antes.pagos) - 1);
      assert.equal(Number(despues.devoluciones) - Number(antes.devoluciones), 1);
      const estadoPago = async () => (await conn.execute('SELECT estado FROM pagos WHERE postulante_id = ?', [ficha.id]))[0][0].estado;
      assert.equal(await estadoPago(), 'Devuelto');
      const [[{ n }]] = await conn.execute("SELECT COUNT(*) AS n FROM auditoria WHERE postulante_id = ? AND accion = 'PAGO_DEVUELTO'", [ficha.id]);
      assert.equal(Number(n), 1);
      // Una baja anterior a la migración conserva el pago validado; la migración lo devuelve.
      await conn.execute("UPDATE pagos SET estado = 'Validado' WHERE postulante_id = ?", [ficha.id]);
      await conn.query("ALTER TABLE pagos MODIFY estado ENUM('Pendiente','Validado') NOT NULL DEFAULT 'Pendiente'");
      await inicializarBaseDatos();
      assert.equal(await estadoPago(), 'Devuelto');
      assert.equal(Number((await dao.resumen()).recaudado), Number(despues.recaudado));
      // Sin migrar, la baja ya no suma en la recaudación; la migración del arranque la marca como Devuelto.
      await conn.execute("UPDATE pagos SET estado = 'Validado' WHERE postulante_id = ?", [ficha.id]);
      await conn.query("ALTER TABLE pagos MODIFY estado ENUM('Pendiente','Validado') NOT NULL DEFAULT 'Pendiente'");
      const sinMigrar = await cuadra();
      assert.equal(Number(sinMigrar.devoluciones), Number(despues.devoluciones));
      assert.deepEqual(await aplicarMigraciones(conn), ['estado_devuelto_en_pagos', 'devolucion_de_bajas_anteriores']);
      assert.equal(await estadoPago(), 'Devuelto');
      assert.deepEqual(await aplicarMigraciones(conn), []);
      await cuadra();
      await pedir('/me', 'GET', null, cookie, 401);
      await pedir(ruta, 'GET', null, personal, 404);
      const consultaBloqueada = await pedir('/registro/dni', 'POST', { dni }, null, 403);
      assert.match(consultaBloqueada.datos.error, /próximo proceso/);
      const login = await pedir('/login', 'POST', { email: ficha.email, password }, null, 403);
      const registro = await pedir('/registro/basico', 'POST', { ...alta, emailPersonal: 'otro@example.invalid' }, null, 403);
      assert.match(login.datos.error, /próximo proceso/);
      assert.equal(registro.datos.error, login.datos.error);
      await pedir('/login', 'POST', { email: ficha.email, password: 'otra' }, null, 401);
      const siguiente = crearPostulanteDAO(require('../server/container').pool, 'Admisión 2028-I');
      assert.equal(await siguiente.estaBloqueado(dni), false);
      const nuevoId = await siguiente.crearBorrador(identidad.nombres, identidad.apellidos, emailPersonal, dni);
      assert.notEqual(nuevoId, ficha.id);
    } else {
      const { datos } = await pedir(ruta + '/verificacion', 'POST', { resultado: 'Aprobado' }, personal, 200);
      assert.ok(datos.ticket);
      await pedir(ruta, 'DELETE', null, personal, 409);
    }
  }
  await cuadra();
  console.log('PASS | Identidad persistida, tres reenvíos, aprobación con ticket, baja con devolución del pago, recaudación igual a S/ 400 por inscrito, migraciones del arranque, sesión revocada y nueva convocatoria.');
};
