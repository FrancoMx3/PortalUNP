const ejecutarTransaccion = require('../db/transaccion');

function crearPostulanteDAO(pool) {
  return {
    async buscarPorCorreoPersonal(emailPersonal) {
      const [filas] = await pool.execute(
        'SELECT id, registro_completo FROM postulantes WHERE email_personal = ?',
        [emailPersonal]
      );
      return filas[0] || null;
    },

    async crearBorrador(nombres, apellidos, emailPersonal) {
      return ejecutarTransaccion(pool, async (conexion) => {
        const [resultado] = await conexion.execute(
          'INSERT INTO postulantes (nombres, apellidos, email_personal) VALUES (?, ?, ?)',
          [nombres, apellidos, emailPersonal]
        );
        await conexion.execute(
          `INSERT INTO postulante_etapas (postulante_id, etapa_codigo, estado, fecha)
           SELECT ?, codigo, IF(codigo = 'P01', 'Confirmado', 'Pendiente'), IF(codigo = 'P01', CURDATE(), NULL)
             FROM etapas`,
          [resultado.insertId]
        );
        return resultado.insertId;
      });
    },

    async actualizarBorrador(id, nombres, apellidos) {
      await pool.execute(
        'UPDATE postulantes SET nombres = ?, apellidos = ? WHERE id = ?',
        [nombres, apellidos, id]
      );
    },

    async buscarDatosRegistro(id) {
      const [filas] = await pool.execute(
        'SELECT id, nombres, apellidos, registro_completo FROM postulantes WHERE id = ?',
        [id]
      );
      return filas[0] || null;
    },

    async buscarPorDNI(dni) {
      const [filas] = await pool.execute('SELECT id FROM postulantes WHERE dni = ?', [dni]);
      return filas[0] || null;
    },

    async existeCorreoInstitucional(email) {
      const [filas] = await pool.execute('SELECT 1 FROM postulantes WHERE email = ?', [email]);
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
        `SELECT id, password_hash, sesion_version
           FROM postulantes WHERE email = ? AND registro_completo = 1`,
        [email]
      );
      return filas[0] || null;
    },

    async obtenerVersionSesion(id) {
      const [filas] = await pool.execute(
        'SELECT sesion_version FROM postulantes WHERE id = ? AND registro_completo = 1',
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
                p.estado_documentos AS estadoDocumentos, p.observacion_documentos AS observacionDocumentos,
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
          WHERE p.id = ?`,
        [id]
      );
      return filas[0] || null;
    },

    async buscarDocumentos(id) {
      const [filas] = await pool.execute(
        `SELECT estado_documentos AS estado, foto_archivo AS foto,
                dni_frente_archivo AS dni_frente, dni_reverso_archivo AS dni_reverso
           FROM postulantes WHERE id = ? AND registro_completo = 1`,
        [id]
      );
      return filas[0] || null;
    },

    async reemplazarDocumentos(id, archivos) {
      const columnas = { foto: 'foto_archivo', dni_frente: 'dni_frente_archivo', dni_reverso: 'dni_reverso_archivo' };
      const asignaciones = [];
      const valores = [];
      for (const [campo, nombre] of Object.entries(archivos)) {
        asignaciones.push(`${columnas[campo]} = ?`);
        valores.push(nombre);
      }
      const [resultado] = await pool.execute(
        `UPDATE postulantes
            SET ${asignaciones.join(', ')}, estado_documentos = 'Pendiente', observacion_documentos = NULL
          WHERE id = ? AND estado_documentos = 'Observado'`,
        [...valores, id]
      );
      return resultado.affectedRows === 1;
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
