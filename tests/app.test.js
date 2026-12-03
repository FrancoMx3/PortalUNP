process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-de-pruebas-con-mas-de-treinta-y-dos-caracteres';

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('cheerio/slim');
const crearApp = require('../server/app');
const ApplicationError = require('../server/models/applicationError');

test('la vista, las rutas y las cookies conservan el flujo HTTP del portal', async (context) => {
  const llamadas = {};
  const versiones = { 5: 0 };
  const app = crearApp({
    sesionService: {
      versionPostulante: async (id) => (id in versiones ? versiones[id] : null),
      cerrarSesionPostulante: async (id) => { versiones[id] += 1; }
    },
    authService: {
      iniciarSesion: async (email, password) => {
        llamadas.login = { email, password };
        return { id: 5, version: versiones[5], perfil: { postulante: { id: 5 }, etapas: [], pago: null } };
      }
    },
    consultarIdentidad: async (dni) => {
      if (dni === '00009999') {
        throw new ApplicationError(404, 'No se encontraron datos.', {
          permitirIngresoManual: true,
          codigo: 'NO_ENCONTRADO'
        });
      }
      return { dni, nombres: 'Ana', apellidos: 'Pérez', origen: 'decolecta.com' };
    },
    registroService: {
      validarDniDisponible: async () => {},
      registrarBasico: async (body, idRegistro) => {
        llamadas.basico = { body, idRegistro };
        return { id: 9, status: 201, pagado: false };
      },
      registrarPago: async (id) => {
        llamadas.pago = id;
        return { referencia: 'TXN-1', monto: 400, estado: 'Validado' };
      },
      completarRegistro: async ({ id }) => ({ id, perfil: { postulante: { id }, etapas: [], pago: null } })
    },
    perfilService: {
      obtenerPerfil: async (id) => ({ postulante: { id }, etapas: [], pago: null }),
      obtenerFoto: async () => null
    }
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const base = `http://127.0.0.1:${server.address().port}`;
  const vista = await fetch(base);
  assert.equal(vista.status, 200);
  assert.match(vista.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(vista.headers.get('x-frame-options'), 'DENY');
  assert.equal(vista.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(vista.headers.get('x-powered-by'), null);
  const html = await vista.text();
  assert.match(html, /Portal Académico/);
  assert.match(html, /consultaremos automáticamente/);
  assert.match(html, /id="identidadManualAyuda" class="hidden"/);
  const $ = load(html);
  assert.equal($('#rd').closest('.field').find('button, a').length, 0);
  const script = await (await fetch(`${base}/app.js`)).text();
  assert.match(script, /\$\("rd"\)\.oninput = consultarDni;/);
  assert.doesNotMatch(script, /api\.decolecta\.com|DECOLECTA_TOKEN|Authorization/i);
  for (const ruta of ['/app.js', '/styles.css', '/img/EscudoUNP.png']) {
    const recurso = await fetch(`${base}${ruta}`);
    assert.equal(recurso.status, 200);
  }

  const consulta = await fetch(`${base}/api/registro/dni`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dni: '00001234' })
  });
  const { comprobante } = await consulta.json();
  const manualSinPermiso = await fetch(`${base}/api/registro/identidad-manual`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dni: '00001234', nombres: 'MARÍA ANA', apellidos: 'PÉREZ RÍOS' })
  });
  assert.equal(manualSinPermiso.status, 403);
  const consultaFallida = await fetch(`${base}/api/registro/dni`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dni: '00009999' })
  });
  assert.equal(consultaFallida.status, 404);
  const { permisoManual } = await consultaFallida.json();
  assert.ok(permisoManual);
  const permisoParaOtroDni = await fetch(`${base}/api/registro/identidad-manual`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dni: '00009998', permisoManual, nombres: 'MARÍA ANA', apellidos: 'PÉREZ RÍOS' })
  });
  assert.equal(permisoParaOtroDni.status, 403);
  const identidadManual = await fetch(`${base}/api/registro/identidad-manual`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dni: '00009999', permisoManual, nombres: 'MARÍA ANA', apellidos: 'PÉREZ RÍOS' })
  });
  assert.equal(identidadManual.status, 200);
  const manual = await identidadManual.json();
  assert.equal(manual.origen, 'manual');
  assert.equal(manual.nombres, 'MARÍA ANA');
  const manualInvalida = await fetch(`${base}/api/registro/identidad-manual`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dni: '00009999', permisoManual, nombres: '<script>', apellidos: 'Pérez' })
  });
  assert.equal(manualInvalida.status, 400);
  const sinConsulta = await fetch(`${base}/api/registro/basico`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dni: '00004321', comprobante })
  });
  assert.equal(sinConsulta.status, 400);
  const basico = await fetch(`${base}/api/registro/basico`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dni: '00001234', comprobante, nombres: 'Ignorado', emailPersonal: 'ana@example.com' })
  });
  assert.equal(llamadas.basico.body.nombres, 'Ana');
  assert.equal(basico.status, 201);
  assert.deepEqual(await basico.json(), { pagado: false });
  assert.equal(llamadas.basico.idRegistro, null);
  const cookieRegistro = basico.headers.get('set-cookie').split(';')[0];

  const pago = await fetch(`${base}/api/registro/pago`, { method: 'POST', headers: { Cookie: cookieRegistro } });
  assert.equal(pago.status, 200);
  assert.equal(llamadas.pago, 9);

  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'a@example.com', password: 'secreto' })
  });
  assert.equal(login.status, 200);
  assert.deepEqual(llamadas.login, { email: 'a@example.com', password: 'secreto' });
  const cookieSesion = login.headers.get('set-cookie').split(';')[0];

  const perfil = await fetch(`${base}/api/me`, { headers: { Cookie: cookieSesion } });
  assert.equal(perfil.status, 200);
  assert.deepEqual(await perfil.json(), { postulante: { id: 5 }, etapas: [], pago: null });

  assert.equal(perfil.headers.get('cache-control'), 'no-store');

  const sinSesion = await fetch(`${base}/api/me`);
  assert.equal(sinSesion.status, 401);

  const salida = await fetch(`${base}/api/logout`, { method: 'POST', headers: { Cookie: cookieSesion } });
  assert.equal(salida.status, 200);
  const reutilizada = await fetch(`${base}/api/me`, { headers: { Cookie: cookieSesion } });
  assert.equal(reutilizada.status, 401);

  const solicitudGrande = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ datos: 'x'.repeat(100 * 1024) })
  });
  assert.equal(solicitudGrande.status, 413);
  assert.deepEqual(await solicitudGrande.json(), {
    error: 'La solicitud supera el tamaño máximo permitido.'
  });

  const desconocida = await fetch(`${base}/api/no-existe`);
  assert.equal(desconocida.status, 404);
  assert.deepEqual(await desconocida.json(), { error: 'Ruta no encontrada.' });
});

test('el panel del personal exige sesión, respeta los permisos del rol y la verificación del QR es pública', async (context) => {
  const usuarios = { 3: { id: 3, nombres: 'Ivan Yamil', apellidos: 'Jaramillo Nuñez', rol: 'TESORERIA', activo: 1, sesion_version: 0 } };
  const app = crearApp({
    sesionService: {
      versionPostulante: async () => null,
      cerrarSesionPostulante: async () => {},
      personalVigente: async (id, version) => {
        const u = usuarios[id];
        return u && u.sesion_version === version ? u : null;
      },
      cerrarSesionPersonal: async (id) => { usuarios[id].sesion_version += 1; }
    },
    authService: {},
    registroService: {},
    perfilService: {},
    catalogoService: { obtenerCatalogo: async () => ({ convocatoria: 'Admisión 2027-II', areas: [] }) },
    ticketService: { verificar: async (codigo) => ({ valido: false, motivo: `sin ${codigo}` }) },
    saludService: { estado: async () => ({ estado: 'ok', version: '1.0.0', bd: { estado: 'ok' } }) },
    adminService: {
      iniciarSesion: async () => ({ id: 3, version: 0, usuario: { id: 3, rol: 'TESORERIA', permisos: ['ver_postulantes'] } }),
      perfilUsuario: (u) => ({ id: u.id, rol: u.rol }),
      listarPostulantes: async () => ({ total: 0, pagina: 1, porPagina: 20, filas: [] }),
      verificarDocumentos: async () => { throw new Error('no debería llamarse'); }
    }
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  assert.equal((await fetch(`${base}/api/admin/me`)).status, 401);

  const salud = await fetch(`${base}/api/salud`);
  assert.equal(salud.status, 200);
  assert.equal((await salud.json()).bd.estado, 'ok');

  const catalogo = await fetch(`${base}/api/catalogos`);
  assert.equal(catalogo.status, 200);
  assert.equal((await catalogo.json()).convocatoria, 'Admisión 2027-II');

  const verificacion = await fetch(`${base}/api/verificar?c=2027II-00001&f=0000000000000000`);
  assert.equal(verificacion.status, 200);
  assert.equal((await verificacion.json()).valido, false);

  const login = await fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ijaramillo@unp.edu.pe', password: 'x' })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^personal=/);

  const lista = await fetch(`${base}/api/admin/postulantes`, { headers: { Cookie: cookie } });
  assert.equal(lista.status, 200);

  const verificar = await fetch(`${base}/api/admin/postulantes/7/verificacion`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ resultado: 'Aprobado' })
  });
  assert.equal(verificar.status, 403);
  assert.equal((await fetch(`${base}/api/admin/monitoreo`, { headers: { Cookie: cookie } })).status, 403);

  await fetch(`${base}/api/admin/logout`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal((await fetch(`${base}/api/admin/me`, { headers: { Cookie: cookie } })).status, 401);
});
