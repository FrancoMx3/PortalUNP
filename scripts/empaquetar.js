// Genera el paquete de despliegue para AWS Elastic Beanstalk a partir del último commit:
//   npm run empaquetar  →  dist/portalunp-v<versión>.zip
// Usa "git archive", así que solo incluye archivos versionados (nunca .env, node_modules, uploads ni logs).
// Las carpetas marcadas con export-ignore en .gitattributes (tests, .github) tampoco entran.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { version } = require('../package.json');

const raiz = path.join(__dirname, '..');
const destino = path.join(raiz, 'dist', `portalunp-v${version}.zip`);
const git = (args) => execFileSync('git', args, { cwd: raiz, encoding: 'utf8' }).trim();

const pendientes = git(['status', '--porcelain']);
if (pendientes) console.warn('Aviso: hay cambios sin commit; el paquete usa el último commit.\n' + pendientes + '\n');

fs.mkdirSync(path.dirname(destino), { recursive: true });
git(['archive', '--format=zip', `--output=${destino}`, 'HEAD']);

const contenido = git(['ls-tree', '-r', '--name-only', 'HEAD']).split('\n');
const ignorados = ['tests/', '.github/'];
const incluidos = contenido.filter((f) => f !== '.editorconfig' && !ignorados.some((i) => f.startsWith(i)));
const obligatorios = ['package.json', 'package-lock.json', 'Procfile', 'server/server.js', 'server/db/schema.sql',
  '.ebextensions/01_entorno.config', '.platform/nginx/conf.d/portalunp.conf'];
const faltan = obligatorios.filter((f) => !incluidos.includes(f));
if (faltan.length) {
  console.error('Faltan archivos en el paquete: ' + faltan.join(', '));
  process.exit(1);
}

const datos = fs.readFileSync(destino);
console.log('Paquete listo para Elastic Beanstalk');
console.log('  archivo : ' + path.relative(raiz, destino));
console.log('  commit  : ' + git(['rev-parse', '--short', 'HEAD']) + ' (' + (git(['describe', '--tags', '--always'])) + ')');
console.log('  tamaño  : ' + datos.length.toLocaleString('es-PE') + ' bytes');
console.log('  archivos: ' + incluidos.length);
console.log('  SHA-256 : ' + crypto.createHash('sha256').update(datos).digest('hex'));
