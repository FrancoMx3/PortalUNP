const ejecutarTransaccion = require('../db/transaccion');

const ESTADOS_DOCUMENTOS = ['Pendiente', 'Aprobado', 'Observado'];

function crearAdminDAO(pool) {
  return {
    async listarPostulantes({ texto = '', estado = '', area = '', pagina = 1, porPagina = 20 } = {}) {
      const condiciones = ['p.registro_completo = 1'];
      const valores = [];
      if (texto) {
        condiciones.push('(p.dni LIKE ? OR p.email LIKE ? OR CONCAT(p.nombres, \' \', p.apellidos) LIKE ?)');
        const patron = `%${texto}%`;
        valores.push(patron, patron, patron);
      }
      if (ESTADOS_DOCUMENTOS.includes(estado)) {
        condiciones.push('p.estado_documentos = ?');
        valores.push(estado);
      }
      if (/^[A-D]$/.test(area)) {
        condiciones.push('a.codigo = ?');
        valores.push(area);
      }
      const donde = condiciones.join(' AND ');
      const limite = Math.min(Math.max(Number(porPagina) || 20, 1), 100);
      const desde = (Math.max(Number(pagina) || 1, 1) - 1) * limite;

      const [[{ total }]] = await pool.execute(
        `SELECT COUNT(*) AS total
           FROM postulantes p
           LEFT JOIN escuelas e ON e.id = p.escuela_id
           LEFT JOIN areas a ON a.id = e.area_id
          WHERE ${donde}`,
        valores
      );
      const [filas] = await pool.query(
        `SELECT p.id, p.nombres, p.apellidos, p.dni, p.email, p.estado_documentos AS estadoDocumentos,
                e.nombre AS escuela, a.codigo AS areaCodigo,
                DATE_FORMAT(p.completado_en, '%Y-%m-%d %H:%i') AS completadoEn,
                pg.estado AS estadoPago
           FROM postulantes p
           LEFT JOIN escuelas e ON e.id = p.escuela_id
           LEFT JOIN areas a ON a.id = e.area_id
           LEFT JOIN pagos pg ON pg.postulante_id = p.id
          WHERE ${donde}
          ORDER BY p.completado_en DESC, p.id DESC
          LIMIT ${limite} OFFSET ${desde}`,
        valores
      );
      return { total: Number(total), pagina: desde / limite + 1, porPagina: limite, filas };
    },

    async buscarPostulante(id) {
      const [filas] = await pool.execute(
        `SELECT p.id, p.nombres, p.apellidos, p.dni, p.telefono, p.email,
                p.email_personal AS emailPersonal, p.convocatoria, p.modalidad, p.registro_completo AS registroCompleto,
                p.estado_documentos AS estadoDocumentos, p.observacion_documentos AS observacionDocumentos,
                p.foto_archivo AS foto, p.dni_frente_archivo AS dniFrente, p.dni_reverso_archivo AS dniReverso,
                DATE_FORMAT(p.creado_en, '%Y-%m-%d %H:%i') AS creadoEn,
                DATE_FORMAT(p.completado_en, '%Y-%m-%d %H:%i') AS completadoEn,
                e.nombre AS escuela, e.facultad, a.codigo AS areaCodigo, a.nombre AS area, t.nombre AS turno
           FROM postulantes p
           LEFT JOIN escuelas e ON e.id = p.escuela_id
           LEFT JOIN areas a ON a.id = e.area_id
           LEFT JOIN turnos t ON t.id = a.turno_id
          WHERE p.id = ?`,
        [id]
      );
      return filas[0] || null;
    },

    async buscarPago(postulanteId) {
      const [filas] = await pool.execute(
        `SELECT referencia, monto, estado, metodo, DATE_FORMAT(pagado_en, '%Y-%m-%d %H:%i') AS fecha
           FROM pagos WHERE postulante_id = ?`,
        [postulanteId]
      );
      return filas[0] || null;
    },

    async listarValidaciones(postulanteId) {
      const [filas] = await pool.execute(
        `SELECT v.resultado, v.observacion, DATE_FORMAT(v.creado_en, '%Y-%m-%d %H:%i') AS fecha,
                CONCAT(u.nombres, ' ', u.apellidos) AS usuario, u.cargo
           FROM validaciones v
           JOIN usuarios u ON u.id = v.usuario_id
          WHERE v.postulante_id = ?
          ORDER BY v.id DESC`,
        [postulanteId]
      );
      return filas;
    },

    async registrarVerificacion(postulanteId, usuarioId, resultado, observacion) {
      return ejecutarTransaccion(pool, async (conexion) => {
        const [actualizado] = await conexion.execute(
          `UPDATE postulantes
              SET estado_documentos = ?, observacion_documentos = ?
            WHERE id = ? AND registro_completo = 1 AND estado_documentos <> 'Aprobado'`,
          [resultado, resultado === 'Observado' ? observacion : null, postulanteId]
        );
        if (actualizado.affectedRows !== 1) return false;
        await conexion.execute(
          'INSERT INTO validaciones (postulante_id, usuario_id, resultado, observacion) VALUES (?, ?, ?, ?)',
          [postulanteId, usuarioId, resultado, observacion || null]
        );
        if (resultado === 'Aprobado') {
          await conexion.execute(
            `UPDATE postulante_etapas SET estado = 'Validado', fecha = CURDATE()
              WHERE postulante_id = ? AND etapa_codigo = 'P03'`,
            [postulanteId]
          );
        }
        return true;
      });
    },

    async restablecerContrasena(postulanteId, passwordHash) {
      const [resultado] = await pool.execute(
        `UPDATE postulantes SET password_hash = ?, sesion_version = sesion_version + 1
          WHERE id = ? AND registro_completo = 1`,
        [passwordHash, postulanteId]
      );
      return resultado.affectedRows === 1;
    },

    async resumen() {
      const [[fila]] = await pool.query(
        `SELECT
           (SELECT COUNT(*) FROM postulantes WHERE registro_completo = 1) AS registrados,
           (SELECT COUNT(*) FROM postulantes WHERE registro_completo = 0) AS borradores,
           (SELECT COUNT(*) FROM pagos WHERE estado = 'Validado') AS pagos,
           (SELECT COALESCE(SUM(monto), 0) FROM pagos WHERE estado = 'Validado') AS recaudado,
           (SELECT COUNT(*) FROM postulantes WHERE registro_completo = 1 AND estado_documentos = 'Pendiente') AS pendientes,
           (SELECT COUNT(*) FROM postulantes WHERE estado_documentos = 'Aprobado') AS aprobados,
           (SELECT COUNT(*) FROM postulantes WHERE estado_documentos = 'Observado') AS observados`
      );
      return fila;
    },

    async postulantesPorArea() {
      const [filas] = await pool.query(
        `SELECT a.codigo, a.nombre, t.nombre AS turno,
                SUM(e.vacantes) AS vacantes,
                (SELECT COUNT(*) FROM postulantes p JOIN escuelas e2 ON e2.id = p.escuela_id
                  WHERE e2.area_id = a.id AND p.registro_completo = 1) AS postulantes
           FROM areas a
           JOIN turnos t ON t.id = a.turno_id
           JOIN escuelas e ON e.area_id = a.id
          GROUP BY a.id, a.codigo, a.nombre, t.nombre
          ORDER BY a.codigo`
      );
      return filas;
    },

    async postulantesPorEscuela() {
      const [filas] = await pool.query(
        `SELECT e.nombre, a.codigo AS area, e.vacantes, COUNT(p.id) AS postulantes
           FROM escuelas e
           JOIN areas a ON a.id = e.area_id
           LEFT JOIN postulantes p ON p.escuela_id = e.id AND p.registro_completo = 1
          GROUP BY e.id, e.nombre, a.codigo, e.vacantes
          ORDER BY postulantes DESC, e.nombre
          LIMIT 40`
      );
      return filas;
    },

    async exportarPostulantes() {
      const [filas] = await pool.query(
        `SELECT p.id, p.apellidos, p.nombres, p.dni, p.email, p.telefono,
                e.nombre AS escuela, a.codigo AS area, p.estado_documentos AS estadoDocumentos,
                pg.referencia, pg.monto, DATE_FORMAT(p.completado_en, '%Y-%m-%d %H:%i') AS completadoEn
           FROM postulantes p
           LEFT JOIN escuelas e ON e.id = p.escuela_id
           LEFT JOIN areas a ON a.id = e.area_id
           LEFT JOIN pagos pg ON pg.postulante_id = p.id
          WHERE p.registro_completo = 1
          ORDER BY p.apellidos, p.nombres`
      );
      return filas;
    }
  };
}

module.exports = crearAdminDAO;
