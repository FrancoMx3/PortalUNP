const ApplicationError = require('../models/applicationError');

const { MENSAJE_BLOQUEO } = require('../models/bajaDocumental');

function crearServicioAutenticacion({ postulanteDAO, perfilService, hasher, hashFalso }) {
  return {
    async iniciarSesion(emailRecibido, passwordRecibida) {
      const email = String(emailRecibido || '').trim().toLowerCase();
      const password = String(passwordRecibida || '');
      const postulante = await postulanteDAO.buscarCredenciales(email);
      const hash = postulante ? postulante.password_hash : hashFalso;
      const valido = await hasher.compare(password, hash);
      if (!postulante || !valido) {
        throw new ApplicationError(401, 'Correo o contraseña incorrectos.');
      }
      if (postulante.bloqueado) throw new ApplicationError(403, MENSAJE_BLOQUEO);
      return {
        id: postulante.id,
        version: Number(postulante.sesion_version) || 0,
        perfil: await perfilService.obtenerPerfil(postulante.id)
      };
    }
  };
}

module.exports = crearServicioAutenticacion;
