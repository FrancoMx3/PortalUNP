function crearServicioSesion({ postulanteDAO, usuarioDAO }) {
  return {
    async versionPostulante(id) {
      return postulanteDAO.obtenerVersionSesion(id);
    },

    async cerrarSesionPostulante(id) {
      if (id) await postulanteDAO.incrementarVersionSesion(id);
    },

    async personalVigente(id, version) {
      const usuario = await usuarioDAO.buscarPorId(id);
      if (!usuario || !usuario.activo || Number(usuario.sesion_version) !== Number(version)) return null;
      return usuario;
    },

    async cerrarSesionPersonal(id) {
      if (id) await usuarioDAO.incrementarVersionSesion(id);
    }
  };
}

module.exports = crearServicioSesion;
