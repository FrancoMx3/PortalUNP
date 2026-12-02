const test = require('node:test');
const assert = require('node:assert/strict');
const { opcionesOrigen } = require('../scripts/respaldo');

const db = { host: 'ensayo.abc.us-east-2.rds.amazonaws.com', ssl: true };
// La prueba solo comprueba la construcción de las opciones, sin conexión de red.
const entorno = { RESPALDO_ORIGEN: 'rds', RESPALDO_CA: __filename };

test('los dos clientes verifican el certificado y el nombre del servidor RDS', () => {
  const oracle = opcionesOrigen(db, entorno);
  assert.equal(oracle.binario, 'mysqldump');
  assert.ok(oracle.argumentos.includes('--ssl-mode=VERIFY_IDENTITY'));
  const maria = opcionesOrigen(db, { ...entorno, RESPALDO_CLIENTE: 'mariadb' });
  assert.equal(maria.binario, 'mariadb-dump');
  assert.ok(maria.argumentos.includes('--ssl-verify-server-cert'));
  for (const config of [oracle, maria]) assert.ok(config.argumentos.includes('--ssl-ca=' + __filename));
});

test('RDS exige selección explícita, endpoint válido, TLS y CA accesible', () => {
  assert.throws(() => opcionesOrigen(db, {}));
  assert.throws(() => opcionesOrigen({ ...db, ssl: false }, entorno));
  assert.throws(() => opcionesOrigen({ ...db, host: 'example.invalid' }, entorno));
  assert.throws(() => opcionesOrigen(db, { ...entorno, RESPALDO_CA: '' }));
  assert.throws(() => opcionesOrigen(db, { ...entorno, RESPALDO_CA: __filename + '.ausente' }));
  assert.equal(opcionesOrigen({ host: '127.0.0.1' }, {}).binario, 'mysqldump');
});
