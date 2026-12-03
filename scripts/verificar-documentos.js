// Se ejecuta en el esquema temporal del ensayo de recuperación.
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const crearPostulanteDAO = require('../server/dao/postulanteDAO');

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
  for (const baja of [true, false]) {
    const dni = baja ? '00000031' : '00000032';
    const emailPersonal = dni + '@example.invalid';
    const { datos: identidad } = await pedir('/registro/dni', 'POST', { dni }, null, 200);
    const alta = { dni, comprobante: identidad.comprobante, emailPersonal, nombres: 'Nombre ignorado' };
    const borrador = (await pedir('/registro/basico', 'POST', alta, null, 201)).cookie;
    await pedir('/registro/pago', 'POST', null, borrador, 200);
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
      await pedir(ruta, 'DELETE', null, personal, 200);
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
  console.log('PASS | Identidad persistida, tres reenvíos, aprobación con ticket, baja, sesión revocada y nueva convocatoria.');
};
