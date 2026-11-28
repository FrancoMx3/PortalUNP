function crearUsuarioDAO(pool) {
  return {
    async buscarCredenciales(email) {
      const [filas] = await pool.execute(
        `SELECT id, password_hash, sesion_version, rol
           FROM usuarios WHERE email = ? AND activo = 1`,
        [email]
      );
      return filas[0] || null;
    },

    async buscarPorId(id) {
      const [filas] = await pool.execute(
        `SELECT id, nombres, apellidos, email, rol, cargo, activo, sesion_version
           FROM usuarios WHERE id = ?`,
        [id]
      );
      return filas[0] || null;
    },

    async incrementarVersionSesion(id) {
      await pool.execute('UPDATE usuarios SET sesion_version = sesion_version + 1 WHERE id = ?', [id]);
    }
  };
}

module.exports = crearUsuarioDAO;
