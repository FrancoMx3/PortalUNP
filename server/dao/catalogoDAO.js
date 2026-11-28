function crearCatalogoDAO(pool) {
  return {
    async listarEscuelas() {
      const [filas] = await pool.execute(
        `SELECT e.id, e.nombre, e.facultad, e.vacantes,
                a.id AS areaId, a.codigo AS areaCodigo, a.nombre AS area,
                t.codigo AS turnoCodigo, t.nombre AS turno,
                DATE_FORMAT(t.fecha_examen, '%Y-%m-%d') AS fechaExamen,
                TIME_FORMAT(t.hora_inicio, '%H:%i') AS horaInicio
           FROM escuelas e
           JOIN areas a ON a.id = e.area_id
           JOIN turnos t ON t.id = a.turno_id
          ORDER BY a.codigo, e.nombre`
      );
      return filas;
    },

    async buscarEscuela(id) {
      const [filas] = await pool.execute('SELECT id, area_id FROM escuelas WHERE id = ?', [id]);
      return filas[0] || null;
    }
  };
}

module.exports = crearCatalogoDAO;
