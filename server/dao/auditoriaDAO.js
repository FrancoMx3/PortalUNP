function crearAuditoriaDAO(pool) {
  return {
    async registrar({ actorTipo, actorId = null, accion, postulanteId = null, detalle = null, ip = null }) {
      await pool.execute(
        `INSERT INTO auditoria (actor_tipo, actor_id, accion, postulante_id, detalle, ip)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [actorTipo, actorId, accion, postulanteId, detalle ? String(detalle).slice(0, 300) : null, ip]
      );
    },

    async listar(limite = 100) {
      const tope = Math.min(Math.max(Number(limite) || 100, 1), 500);
      const [filas] = await pool.query(
        `SELECT au.id, au.actor_tipo AS actorTipo, au.actor_id AS actorId, au.accion,
                au.postulante_id AS postulanteId, au.detalle, au.ip,
                DATE_FORMAT(au.creado_en, '%Y-%m-%d %H:%i:%s') AS fecha,
                CASE au.actor_tipo
                  WHEN 'PERSONAL' THEN (SELECT CONCAT(u.nombres, ' ', u.apellidos) FROM usuarios u WHERE u.id = au.actor_id)
                  WHEN 'POSTULANTE' THEN (SELECT CONCAT(p.nombres, ' ', p.apellidos) FROM postulantes p WHERE p.id = au.actor_id)
                  ELSE 'Sistema'
                END AS actor
           FROM auditoria au
          ORDER BY au.id DESC
          LIMIT ${tope}`
      );
      return filas;
    },

    async listarPorPostulante(postulanteId) {
      const [filas] = await pool.execute(
        `SELECT au.accion, au.detalle, au.actor_tipo AS actorTipo,
                DATE_FORMAT(au.creado_en, '%Y-%m-%d %H:%i:%s') AS fecha,
                CASE au.actor_tipo
                  WHEN 'PERSONAL' THEN (SELECT CONCAT(u.nombres, ' ', u.apellidos) FROM usuarios u WHERE u.id = au.actor_id)
                  WHEN 'POSTULANTE' THEN 'Postulante'
                  ELSE 'Sistema'
                END AS actor
           FROM auditoria au
          WHERE au.postulante_id = ?
          ORDER BY au.id DESC
          LIMIT 50`,
        [postulanteId]
      );
      return filas;
    }
  };
}

module.exports = crearAuditoriaDAO;
