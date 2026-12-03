CREATE TABLE IF NOT EXISTS bajas_documentales (
  postulante_id INT UNSIGNED PRIMARY KEY,
  proceso VARCHAR(40) NOT NULL,
  dni CHAR(8) NOT NULL,
  email VARCHAR(120) NOT NULL,
  usuario_id SMALLINT UNSIGNED NOT NULL,
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_baja_proceso_dni (proceso, dni),
  KEY idx_baja_acceso (proceso, email),
  FOREIGN KEY (postulante_id) REFERENCES postulantes (id),
  FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
