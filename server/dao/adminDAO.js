const ejecutarTransaccion = require('../db/transaccion');

const { MAX_REENVIOS, CONTAR_REENVIOS } = require('../models/bajaDocumental');

const ESTADOS_DOCUMENTOS = ['Pendiente', 'Aprobado', 'Observado'];

// El período corresponde al alta del postulante. La fecha final incluye el día completo.
function periodo({ desde, hasta } = {}) {
  const valores = [];
  let sql = '';
  if (desde) {
    sql += ' AND p.creado_en >= ?';
    valores.push(desde);
  }
  if (hasta) {
    sql += ' AND p.creado_en <= ?';
    valores.push(hasta + ' 23:59:59.999999');
  }
  return { sql, valores };
}

function crearAdminDAO(pool) {
  return {
    async listarPostulantes({ texto = '', estado = '', area = '', pagina = 1, porPagina = 20 } = {}) {
      const condiciones = ['p.registro_completo = 1 AND p.email IS NOT NULL'];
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
                ${CONTAR_REENVIOS} AS reenvios, p.estado_documentos AS estadoDocumentos, p.observacion_documentos AS observacionDocumentos,
                p.foto_archivo AS foto, p.dni_frente_archivo AS dniFrente, p.dni_reverso_archivo AS dniReverso,
                DATE_FORMAT(p.creado_en, '%Y-%m-%d %H:%i') AS creadoEn,
                DATE_FORMAT(p.completado_en, '%Y-%m-%d %H:%i') AS completadoEn,
                e.nombre AS escuela, e.facultad, a.codigo AS areaCodigo, a.nombre AS area, t.nombre AS turno
           FROM postulantes p
           LEFT JOIN escuelas e ON e.id = p.escuela_id
           LEFT JOIN areas a ON a.id = e.area_id
           LEFT JOIN turnos t ON t.id = a.turno_id
          WHERE p.id = ? AND p.email IS NOT NULL`,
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
          `UPDATE postulantes p
              SET estado_documentos = ?, observacion_documentos = ?
            WHERE id = ? AND registro_completo = 1 AND email IS NOT NULL AND (estado_documentos = 'Pendiente' OR (estado_documentos = 'Observado' AND ${CONTAR_REENVIOS} >= ?))
              AND (? = 'Aprobado' OR ${CONTAR_REENVIOS} < ?)`,
          [resultado, resultado === 'Observado' ? observacion : null, postulanteId, MAX_REENVIOS, resultado, MAX_REENVIOS]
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

    // La baja y la devolución del pago forman una sola operación: o se aplican ambas o ninguna.
    async darDeBaja(id, usuarioId) {
      return ejecutarTransaccion(pool, async (conexion) => {
        const [filas] = await conexion.execute(
          `SELECT p.dni, p.email, p.convocatoria, ${CONTAR_REENVIOS} AS reenvios FROM postulantes p
            WHERE p.id = ? AND p.email IS NOT NULL AND p.registro_completo = 1
              AND p.estado_documentos IN ('Pendiente', 'Observado') FOR UPDATE`, [id]
        );
        const ficha = filas[0];
        if (!ficha || ficha.reenvios < MAX_REENVIOS) return null;
        const [pagos] = await conexion.execute(
          `SELECT referencia, monto FROM pagos WHERE postulante_id = ? AND estado = 'Validado' FOR UPDATE`, [id]
        );
        await conexion.execute(
          'INSERT INTO bajas_documentales (postulante_id, proceso, dni, email, usuario_id) VALUES (?, ?, ?, ?, ?)',
          [id, ficha.convocatoria, ficha.dni, ficha.email, usuarioId]
        );
        await conexion.execute(
          `UPDATE postulantes SET dni = NULL, email = NULL, email_personal = CONCAT('baja:', id),
            sesion_version = sesion_version + 1 WHERE id = ?`, [id]
        );
        if (pagos.length) {
          await conexion.execute(
            `UPDATE pagos SET estado = 'Devuelto' WHERE postulante_id = ? AND estado = 'Validado'`, [id]
          );
        }
        return { devolucion: pagos[0] ? { referencia: pagos[0].referencia, monto: Number(pagos[0].monto) } : null };
      });
    },

    async restablecerContrasena(postulanteId, passwordHash) {
      const [resultado] = await pool.execute(
        `UPDATE postulantes SET password_hash = ?, sesion_version = sesion_version + 1
          WHERE id = ? AND registro_completo = 1 AND email IS NOT NULL`,
        [passwordHash, postulanteId]
      );
      return resultado.affectedRows === 1;
    },

    // Recaudación = pagos validados de los postulantes inscritos (registro completo y sin baja).
    // Los pagos de registros sin completar y los de bajas se informan aparte; una baja cuenta como
    // devolución aunque su pago siga en Validado porque aún no se aplicó la migración.
    async resumen(rango) {
      const { sql, valores } = periodo(rango);
      const inscrito = 'p.registro_completo = 1 AND p.email IS NOT NULL AND b.postulante_id IS NULL';
      const devuelto = "pg.id IS NOT NULL AND (b.postulante_id IS NOT NULL OR pg.estado = 'Devuelto')";
      const sinCompletar = "p.registro_completo = 0 AND pg.estado = 'Validado'";
      const [[fila]] = await pool.query(
        `SELECT
           COUNT(CASE WHEN ${inscrito} THEN 1 END) AS registrados,
           COUNT(CASE WHEN p.registro_completo = 0 THEN 1 END) AS borradores,
           COUNT(CASE WHEN ${inscrito} AND pg.estado = 'Validado' THEN 1 END) AS pagos,
           COALESCE(SUM(CASE WHEN ${inscrito} AND pg.estado = 'Validado' THEN pg.monto END), 0) AS recaudado,
           COUNT(CASE WHEN ${sinCompletar} THEN 1 END) AS pagosSinCompletar,
           COALESCE(SUM(CASE WHEN ${sinCompletar} THEN pg.monto END), 0) AS montoSinCompletar,
           COUNT(CASE WHEN ${devuelto} THEN 1 END) AS devoluciones,
           COALESCE(SUM(CASE WHEN ${devuelto} THEN pg.monto END), 0) AS devuelto,
           COUNT(CASE WHEN ${inscrito} AND p.estado_documentos = 'Pendiente' THEN 1 END) AS pendientes,
           COUNT(CASE WHEN ${inscrito} AND p.estado_documentos = 'Aprobado' THEN 1 END) AS aprobados,
           COUNT(CASE WHEN ${inscrito} AND p.estado_documentos = 'Observado' THEN 1 END) AS observados
         FROM postulantes p
         LEFT JOIN pagos pg ON pg.postulante_id = p.id
         LEFT JOIN bajas_documentales b ON b.postulante_id = p.id
         WHERE 1=1${sql}`, valores
      );
      return fila;
    },

    async postulantesPorArea(rango) {
      const { sql, valores } = periodo(rango);
      const [filas] = await pool.query(
        `SELECT a.codigo, a.nombre, t.nombre AS turno,
                SUM(e.vacantes) AS vacantes,
                (SELECT COUNT(*) FROM postulantes p JOIN escuelas e2 ON e2.id = p.escuela_id
                  WHERE e2.area_id = a.id AND p.registro_completo = 1 AND p.email IS NOT NULL${sql}) AS postulantes
           FROM areas a
           JOIN turnos t ON t.id = a.turno_id
           JOIN escuelas e ON e.area_id = a.id
          GROUP BY a.id, a.codigo, a.nombre, t.nombre
          ORDER BY a.codigo`, valores
      );
      return filas;
    },

    async postulantesPorEscuela(rango) {
      const { sql, valores } = periodo(rango);
      const [filas] = await pool.query(
        `SELECT e.nombre, a.codigo AS area, e.vacantes, COUNT(p.id) AS postulantes
           FROM escuelas e
           JOIN areas a ON a.id = e.area_id
           LEFT JOIN postulantes p ON p.escuela_id = e.id AND p.registro_completo = 1 AND p.email IS NOT NULL${sql}
          GROUP BY e.id, e.nombre, a.codigo, e.vacantes
          ORDER BY postulantes DESC, e.nombre
          LIMIT 40`, valores
      );
      return filas;
    },

    async exportarPostulantes(rango) {
      const { sql, valores } = periodo(rango);
      const [filas] = await pool.query(
        `SELECT p.id, p.apellidos, p.nombres, p.dni, p.email, p.telefono,
                e.nombre AS escuela, a.codigo AS area, p.estado_documentos AS estadoDocumentos,
                pg.referencia, pg.monto, DATE_FORMAT(p.completado_en, '%Y-%m-%d %H:%i') AS completadoEn
           FROM postulantes p
           LEFT JOIN escuelas e ON e.id = p.escuela_id
           LEFT JOIN areas a ON a.id = e.area_id
           LEFT JOIN pagos pg ON pg.postulante_id = p.id
          WHERE p.registro_completo = 1 AND p.email IS NOT NULL${sql}
          ORDER BY p.apellidos, p.nombres`, valores
      );
      return filas;
    }
  };
}

module.exports = crearAdminDAO;
