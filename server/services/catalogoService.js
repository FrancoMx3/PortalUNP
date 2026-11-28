const { CONVOCATORIA, MODALIDAD } = require('../config');

function crearServicioCatalogo({ catalogoDAO }) {
  return {
    async obtenerCatalogo() {
      const escuelas = await catalogoDAO.listarEscuelas();
      const areas = [];
      const porCodigo = {};
      for (const fila of escuelas) {
        if (!porCodigo[fila.areaCodigo]) {
          porCodigo[fila.areaCodigo] = {
            codigo: fila.areaCodigo,
            nombre: fila.area,
            turno: { codigo: fila.turnoCodigo, nombre: fila.turno, fecha: fila.fechaExamen, horaInicio: fila.horaInicio },
            escuelas: []
          };
          areas.push(porCodigo[fila.areaCodigo]);
        }
        porCodigo[fila.areaCodigo].escuelas.push({
          id: fila.id,
          nombre: fila.nombre,
          facultad: fila.facultad,
          vacantes: fila.vacantes
        });
      }
      return { convocatoria: CONVOCATORIA, modalidad: MODALIDAD, areas };
    }
  };
}

module.exports = crearServicioCatalogo;
