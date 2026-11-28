const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

const CABECERA = Buffer.from('UNP1');
const NOMBRE_VALIDO = /^[0-9a-f]{32}\.(jpg|png|webp)\.enc$/;

function crearAlmacenamientoArchivos(directorio, clave) {
  if (!clave || clave.length !== 32) {
    throw new Error('Falta la clave de cifrado de archivos (ARCHIVOS_CLAVE).');
  }

  function ruta(nombre) {
    if (!NOMBRE_VALIDO.test(nombre)) throw new Error('Nombre de archivo no válido.');
    return path.join(directorio, nombre);
  }

  return {
    async guardar(buffer, tipo) {
      const nombre = `${crypto.randomBytes(16).toString('hex')}.${tipo}.enc`;
      const iv = crypto.randomBytes(12);
      const cifrador = crypto.createCipheriv('aes-256-gcm', clave, iv);
      const contenido = Buffer.concat([cifrador.update(buffer), cifrador.final()]);
      const etiqueta = cifrador.getAuthTag();
      await fs.writeFile(ruta(nombre), Buffer.concat([CABECERA, iv, etiqueta, contenido]), { flag: 'wx' });
      return nombre;
    },

    async leer(nombre) {
      const datos = await fs.readFile(ruta(nombre));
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
      await fs.unlink(ruta(nombre));
    }
  };
}

module.exports = crearAlmacenamientoArchivos;
