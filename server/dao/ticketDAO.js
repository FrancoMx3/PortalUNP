const ejecutarTransaccion = require('../db/transaccion');
const { primerAsientoLibre } = require('../models/ticket');

const SELECT_TICKET = `
  SELECT tk.id, tk.codigo, tk.postulante_id AS postulanteId, tk.asiento,
         DATE_FORMAT(tk.emitido_en, '%Y-%m-%d %H:%i') AS emitidoEn,
         t.nombre AS turno, DATE_FORMAT(t.fecha_examen, '%Y-%m-%d') AS fechaExamen,
         TIME_FORMAT(t.hora_apertura, '%H:%i') AS horaApertura,
         TIME_FORMAT(t.hora_cierre_puertas, '%H:%i') AS horaCierre,
         TIME_FORMAT(t.hora_inicio, '%H:%i') AS horaInicio,
         TIME_FORMAT(t.hora_fin, '%H:%i') AS horaFin,
         au.codigo AS aula, au.pabellon, au.piso, au.puerta,
         p.nombres, p.apellidos, p.dni, e.nombre AS escuela, a.codigo AS areaCodigo, a.nombre AS area
    FROM tickets tk
    JOIN turnos t ON t.id = tk.turno_id
    JOIN aulas au ON au.id = tk.aula_id
    JOIN postulantes p ON p.id = tk.postulante_id
    LEFT JOIN escuelas e ON e.id = p.escuela_id
    LEFT JOIN areas a ON a.id = e.area_id`;

function crearTicketDAO(pool) {
  return {
    async buscarPorPostulante(postulanteId) {
      const [filas] = await pool.execute(`${SELECT_TICKET} WHERE tk.postulante_id = ?`, [postulanteId]);
      return filas[0] || null;
    },

    async buscarPorCodigo(codigo) {
      const [filas] = await pool.execute(`${SELECT_TICKET} WHERE tk.codigo = ?`, [codigo]);
      return filas[0] || null;
    },

    // Asigna el primer asiento libre del turno del área en la primera aula con aforo.
    // Las filas de aulas se bloquean (FOR UPDATE) para que dos emisiones simultáneas
    // no superen el aforo.
    async emitir(postulanteId, codigo, usuarioId) {
      return ejecutarTransaccion(pool, async (conexion) => {
        const [[postulante]] = await conexion.execute(
          `SELECT p.id, p.estado_documentos AS estado, a.turno_id AS turnoId, t.nombre AS turno
             FROM postulantes p
             JOIN escuelas e ON e.id = p.escuela_id
             JOIN areas a ON a.id = e.area_id
             JOIN turnos t ON t.id = a.turno_id
            WHERE p.id = ? FOR UPDATE`,
          [postulanteId]
        );
        if (!postulante) return { error: 'SIN_ESCUELA' };
        if (postulante.estado !== 'Aprobado') return { error: 'NO_APROBADO' };
        const [[existente]] = await conexion.execute('SELECT id FROM tickets WHERE postulante_id = ?', [postulanteId]);
        if (existente) return { error: 'YA_EMITIDO' };

        const [aulas] = await conexion.execute('SELECT id, aforo FROM aulas ORDER BY id FOR UPDATE');
        const [ocupados] = await conexion.execute(
          'SELECT aula_id AS aulaId, asiento FROM tickets WHERE turno_id = ?',
          [postulante.turnoId]
        );
        for (const aula of aulas) {
          const asientos = ocupados.filter((o) => o.aulaId === aula.id).map((o) => o.asiento);
          const asiento = primerAsientoLibre(asientos, aula.aforo);
          if (asiento === null) continue;
          await conexion.execute(
            `INSERT INTO tickets (codigo, postulante_id, turno_id, aula_id, asiento, emitido_por)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [codigo, postulanteId, postulante.turnoId, aula.id, asiento, usuarioId || null]
          );
          await conexion.execute(
            `UPDATE postulante_etapas SET estado = 'Validado', fecha = CURDATE()
              WHERE postulante_id = ? AND etapa_codigo = 'P04'`,
            [postulanteId]
          );
          return { ok: true };
        }
        return { error: 'SIN_AFORO', turno: postulante.turno };
      });
    },

    async anular(postulanteId) {
      return ejecutarTransaccion(pool, async (conexion) => {
        const [resultado] = await conexion.execute('DELETE FROM tickets WHERE postulante_id = ?', [postulanteId]);
        if (resultado.affectedRows !== 1) return false;
        await conexion.execute(
          `UPDATE postulante_etapas SET estado = 'Pendiente', fecha = NULL
            WHERE postulante_id = ? AND etapa_codigo = 'P04'`,
          [postulanteId]
        );
        return true;
      });
    },

    async ocupacion() {
      const [filas] = await pool.query(
        `SELECT t.nombre AS turno, au.codigo AS aula, au.pabellon, au.aforo, COUNT(tk.id) AS ocupados
           FROM turnos t
           CROSS JOIN aulas au
           LEFT JOIN tickets tk ON tk.turno_id = t.id AND tk.aula_id = au.id
          GROUP BY t.id, t.nombre, au.id, au.codigo, au.pabellon, au.aforo
         HAVING ocupados > 0
          ORDER BY t.id, au.id`
      );
      return filas;
    }
  };
}

module.exports = crearTicketDAO;
