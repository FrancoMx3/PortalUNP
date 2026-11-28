function crearServicioSesion({ postulanteDAO }) {
  return {
    async versionPostulante(id) {
      return postulanteDAO.obtenerVersionSesion(id);
    },

    async cerrarSesionPostulante(id) {
      if (id) await postulanteDAO.incrementarVersionSesion(id);
    }
  };
}

module.exports = crearServicioSesion;
