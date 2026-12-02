const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

const CABECERA = Buffer.from('UNP1');
const NOMBRE_VALIDO = /^[0-9a-f]{32}\.(jpg|png|webp)\.enc$/;

// Destino en disco: carpeta uploads/ del servidor.
function destinoDisco(directorio) {
  const ruta = (nombre) => path.join(directorio, nombre);
  return {
    escribir: (nombre, datos) => fs.writeFile(ruta(nombre), datos, { flag: 'wx' }),
    leer: (nombre) => fs.readFile(ruta(nombre)),
    eliminar: (nombre) => fs.unlink(ruta(nombre))
  };
}

// Destino en MySQL: tabla archivos. Se usa en AWS porque el disco de la instancia se pierde al redesplegar.
function destinoBD(pool) {
  return {
    async escribir(nombre, datos) {
      await pool.execute('INSERT INTO archivos (nombre, contenido) VALUES (?, ?)', [nombre, datos]);
    },
    async leer(nombre) {
      const [filas] = await pool.execute('SELECT contenido FROM archivos WHERE nombre = ?', [nombre]);
      if (!filas.length) {
        const error = new Error('Archivo no encontrado.');
        error.code = 'ENOENT';
        throw error;
      }
      return Buffer.from(filas[0].contenido);
    },
    async eliminar(nombre) {
      await pool.execute('DELETE FROM archivos WHERE nombre = ?', [nombre]);
    }
  };
}

// Guarda las imágenes del postulante cifradas con AES-256-GCM: 'UNP1' + iv(12) + etiqueta(16) + contenido.
function crearAlmacenamientoArchivos(directorio, clave, { modo = 'disco', pool = null } = {}) {
  if (!clave || clave.length !== 32) {
    throw new Error('Falta la clave de cifrado de archivos (ARCHIVOS_CLAVE).');
  }
  if (modo === 'bd' && !pool) throw new Error('El almacenamiento en base de datos necesita la conexión a MySQL.');
  const destino = modo === 'bd' ? destinoBD(pool) : destinoDisco(directorio);

  function validar(nombre) {
    if (!NOMBRE_VALIDO.test(nombre)) throw new Error('Nombre de archivo no válido.');
    return nombre;
  }

  return {
    modo,

    async guardar(buffer, tipo) {
      const nombre = `${crypto.randomBytes(16).toString('hex')}.${tipo}.enc`;
      const iv = crypto.randomBytes(12);
      const cifrador = crypto.createCipheriv('aes-256-gcm', clave, iv);
      const contenido = Buffer.concat([cifrador.update(buffer), cifrador.final()]);
      const etiqueta = cifrador.getAuthTag();
      await destino.escribir(validar(nombre), Buffer.concat([CABECERA, iv, etiqueta, contenido]));
      return nombre;
    },

    async leer(nombre) {
      const datos = await destino.leer(validar(nombre));
      if (!datos.subarray(0, 4).equals(CABECERA)) throw new Error('Archivo con formato desconocido.');
      const iv = datos.subarray(4, 16);
      const etiqueta = datos.subarray(16, 32);
      const descifrador = crypto.createDecipheriv('aes-256-gcm', clave, iv);
      descifrador.setAuthTag(etiqueta);
      return Buffer.concat([descifrador.update(datos.subarray(32)), descifrador.final()]);
    },

    tipo(nombre) {
      const coincidencia = NOMBRE_VALIDO.exec(nombre || '');
      return coincidencia ? coincidencia[1] : null;
    },

    async eliminar(nombre) {
      await destino.eliminar(validar(nombre));
    }
  };
}

module.exports = crearAlmacenamientoArchivos;
