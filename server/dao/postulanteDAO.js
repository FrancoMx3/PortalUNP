const ejecutarTransaccion = require('../db/transaccion');

const { CONVOCATORIA } = require('../config');
const ApplicationError = require('../models/applicationError');
const { MENSAJE_BLOQUEO, MAX_REENVIOS, CONTAR_REENVIOS } = require('../models/bajaDocumental');

function crearPostulanteDAO(pool, convocatoria = CONVOCATORIA) {
  return {
    async estaBloqueado(dni) {
      const [filas] = await pool.execute('SELECT 1 FROM bajas_documentales WHERE proceso = ? AND dni = ?', [convocatoria, dni]);
      return filas.length > 0;
    },

    async buscarPorCorreoPersonal(emailPersonal) {
      const [filas] = await pool.execute(
        'SELECT id, dni, registro_completo FROM postulantes WHERE email_personal = ?',
        [emailPersonal]
      );
      return filas[0] || null;
    },

    async crearBorrador(nombres, apellidos, emailPersonal, dni) {
      return ejecutarTransaccion(pool, async (conexion) => {
        const [resultado] = await conexion.execute(
          'INSERT INTO postulantes (nombres, apellidos, email_personal, dni, convocatoria) VALUES (?, ?, ?, ?, ?)',
          [nombres, apellidos, emailPersonal, dni, convocatoria]
        );
        const [bloqueos] = await conexion.execute(
          'SELECT 1 FROM bajas_documentales WHERE proceso = ? AND dni = ? LOCK IN SHARE MODE', [convocatoria, dni]
        );
        if (bloqueos.length) throw new ApplicationError(403, MENSAJE_BLOQUEO);
        await conexion.execute(
          `INSERT INTO postulante_etapas (postulante_id, etapa_codigo, estado, fecha)
           SELECT ?, codigo, IF(codigo = 'P01', 'Confirmado', 'Pendiente'), IF(codigo = 'P01', CURDATE(), NULL)
             FROM etapas`,
          [resultado.insertId]
        );
        return resultado.insertId;
      });
    },

    async actualizarBorrador(id, nombres, apellidos, dni) {
      const [resultado] = await pool.execute(
        'UPDATE postulantes SET nombres = ?, apellidos = ?, dni = ? WHERE id = ? AND registro_completo = 0 AND (dni IS NULL OR dni = ?)',
        [nombres, apellidos, dni, id, dni]
      );
      if (!resultado.affectedRows) throw new ApplicationError(409, 'El borrador cambió. Vuelve al primer paso.');
    },

    async buscarDatosRegistro(id) {
      const [filas] = await pool.execute(
        'SELECT id, dni, nombres, apellidos, registro_completo FROM postulantes WHERE id = ?',
        [id]
      );
      return filas[0] || null;
    },

    async buscarPorDNI(dni) {
      const [filas] = await pool.execute('SELECT id FROM postulantes WHERE dni = ?', [dni]);
      return filas[0] || null;
    },

    async existeCorreoInstitucional(email) {
      const [filas] = await pool.execute('SELECT 1 FROM postulantes WHERE email = ? UNION ALL SELECT 1 FROM bajas_documentales WHERE proceso = ? AND email = ? LIMIT 1', [email, convocatoria, email]);
      return filas.length > 0;
    },

    async completarRegistro(id, datos) {
      return ejecutarTransaccion(pool, async (conexion) => {
        const [resultado] = await conexion.execute(
          `UPDATE postulantes
              SET dni = ?, telefono = ?, email = ?, password_hash = ?, escuela_id = ?,
                  foto_archivo = ?, dni_frente_archivo = ?, dni_reverso_archivo = ?,
                  registro_completo = 1, completado_en = NOW()
            WHERE id = ? AND registro_completo = 0`,
          [
            datos.dni,
            datos.telefono || null,
            datos.email,
            datos.passwordHash,
            datos.escuelaId,
            datos.foto,
            datos.dniFrente,
            datos.dniReverso,
            id
          ]
        );
        if (resultado.affectedRows !== 1) return false;
        await conexion.execute(
          `UPDATE postulante_etapas SET estado = 'Confirmado', fecha = CURDATE()
            WHERE postulante_id = ? AND etapa_codigo = 'P03'`,
          [id]
        );
        return true;
      });
    },

    async buscarCredenciales(email) {
      const [filas] = await pool.execute(
        `SELECT id, password_hash, sesion_version, 0 AS bloqueado
           FROM postulantes WHERE email = ? AND registro_completo = 1
         UNION ALL SELECT p.id, p.password_hash, p.sesion_version, 1 AS bloqueado
           FROM bajas_documentales b JOIN postulantes p ON p.id = b.postulante_id WHERE b.proceso = ? AND b.email = ?`,
        [email, convocatoria, email]
      );
      return filas[0] || null;
    },

    async obtenerVersionSesion(id) {
      const [filas] = await pool.execute(
        'SELECT sesion_version FROM postulantes WHERE id = ? AND registro_completo = 1 AND email IS NOT NULL',
        [id]
      );
      return filas[0] ? Number(filas[0].sesion_version) : null;
    },

    async incrementarVersionSesion(id) {
      await pool.execute(
        'UPDATE postulantes SET sesion_version = sesion_version + 1 WHERE id = ?',
        [id]
      );
    },

    async buscarPerfil(id) {
      const [filas] = await pool.execute(
        `SELECT p.id, p.dni, p.nombres, p.apellidos, p.telefono, p.email,
                p.email_personal AS emailPersonal, p.convocatoria, p.modalidad,
                ${CONTAR_REENVIOS} AS reenvios, p.estado_documentos AS estadoDocumentos, p.observacion_documentos AS observacionDocumentos,
                e.nombre AS escuela, e.facultad, a.codigo AS areaCodigo, a.nombre AS area,
                t.codigo AS turnoCodigo, t.nombre AS turno,
                DATE_FORMAT(t.fecha_examen, '%Y-%m-%d') AS fechaExamen,
                TIME_FORMAT(t.hora_apertura, '%H:%i') AS horaApertura,
                TIME_FORMAT(t.hora_cierre_puertas, '%H:%i') AS horaCierre,
                TIME_FORMAT(t.hora_inicio, '%H:%i') AS horaInicio,
                TIME_FORMAT(t.hora_fin, '%H:%i') AS horaFin
           FROM postulantes p
           LEFT JOIN escuelas e ON e.id = p.escuela_id
           LEFT JOIN areas a ON a.id = e.area_id
           LEFT JOIN turnos t ON t.id = a.turno_id
          WHERE p.id = ? AND p.email IS NOT NULL`,
        [id]
      );
      return filas[0] || null;
    },

    async buscarDocumentos(id) {
      const [filas] = await pool.execute(
        `SELECT ${CONTAR_REENVIOS} AS reenvios, estado_documentos AS estado, foto_archivo AS foto,
                dni_frente_archivo AS dni_frente, dni_reverso_archivo AS dni_reverso
           FROM postulantes p WHERE id = ? AND registro_completo = 1 AND email IS NOT NULL`,
        [id]
      );
      return filas[0] || null;
    },

    async reemplazarDocumentos(id, archivos, reenvios, ip) {
      const columnas = { foto: 'foto_archivo', dni_frente: 'dni_frente_archivo', dni_reverso: 'dni_reverso_archivo' };
      const asignaciones = [];
      const valores = [];
      for (const [campo, nombre] of Object.entries(archivos)) {
        asignaciones.push(`${columnas[campo]} = ?`);
        valores.push(nombre);
      }
      return ejecutarTransaccion(pool, async (conexion) => {
        const [actualizado] = await conexion.execute(
          `UPDATE postulantes p SET ${asignaciones.join(', ')}, estado_documentos = 'Pendiente', observacion_documentos = NULL
            WHERE p.id = ? AND p.email IS NOT NULL AND estado_documentos = 'Observado'
              AND ${CONTAR_REENVIOS} = ? AND ? < ?`,
          [...valores, id, reenvios, reenvios, MAX_REENVIOS]
        );
        if (!actualizado.affectedRows) return false;
        await conexion.execute(
          `INSERT INTO auditoria (actor_tipo, actor_id, accion, postulante_id, detalle, ip)
           VALUES ('POSTULANTE', ?, 'DOCUMENTOS_REENVIADOS', ?, ?, ?)`,
          [id, id, Object.keys(archivos).join(', '), ip || null]
        );
        return true;
      });
    },

    async buscarFoto(id) {
      const [filas] = await pool.execute(
        'SELECT foto_archivo FROM postulantes WHERE id = ?',
        [id]
      );
      return filas[0] ? filas[0].foto_archivo : null;
    }
  };
}

module.exports = crearPostulanteDAO;
