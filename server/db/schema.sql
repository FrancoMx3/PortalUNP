-- Esquema de la base de datos del Portal de Admisión UNP (MySQL 8 o superior).
-- Los catálogos (turnos, áreas, escuelas y aulas) son datos simulados para la demostración,
-- armados a partir de la información pública de la Universidad Nacional de Piura.

CREATE TABLE IF NOT EXISTS turnos (
  id TINYINT UNSIGNED PRIMARY KEY,
  codigo CHAR(1) NOT NULL,
  nombre VARCHAR(40) NOT NULL,
  fecha_examen DATE NOT NULL,
  hora_apertura TIME NOT NULL,
  hora_cierre_puertas TIME NOT NULL,
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL,
  UNIQUE KEY uq_turnos_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS areas (
  id TINYINT UNSIGNED PRIMARY KEY,
  codigo CHAR(1) NOT NULL,
  nombre VARCHAR(60) NOT NULL,
  turno_id TINYINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_areas_codigo (codigo),
  CONSTRAINT fk_areas_turno FOREIGN KEY (turno_id) REFERENCES turnos (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS escuelas (
  id SMALLINT UNSIGNED PRIMARY KEY,
  area_id TINYINT UNSIGNED NOT NULL,
  facultad VARCHAR(80) NOT NULL,
  nombre VARCHAR(90) NOT NULL,
  vacantes SMALLINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_escuelas_nombre (nombre),
  CONSTRAINT fk_escuelas_area FOREIGN KEY (area_id) REFERENCES areas (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS aulas (
  id SMALLINT UNSIGNED PRIMARY KEY,
  pabellon VARCHAR(60) NOT NULL,
  codigo VARCHAR(10) NOT NULL,
  piso TINYINT UNSIGNED NOT NULL,
  puerta VARCHAR(40) NOT NULL,
  aforo SMALLINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_aulas_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Imágenes cifradas del postulante cuando ALMACENAMIENTO=bd (despliegue en AWS).
CREATE TABLE IF NOT EXISTS archivos (
  nombre VARCHAR(48) PRIMARY KEY,
  contenido MEDIUMBLOB NOT NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS postulantes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombres VARCHAR(80) NOT NULL,
  apellidos VARCHAR(80) NOT NULL,
  email_personal VARCHAR(120) NOT NULL,
  dni CHAR(8) NULL,
  telefono CHAR(9) NULL,
  email VARCHAR(120) NULL,
  password_hash VARCHAR(100) NULL,
  foto_archivo VARCHAR(100) NULL,
  dni_frente_archivo VARCHAR(100) NULL,
  dni_reverso_archivo VARCHAR(100) NULL,
  registro_completo TINYINT(1) NOT NULL DEFAULT 0,
  sesion_version INT UNSIGNED NOT NULL DEFAULT 0,
  convocatoria VARCHAR(40) NOT NULL DEFAULT 'Admisión 2027-II',
  modalidad VARCHAR(40) NOT NULL DEFAULT 'Examen ordinario',
  escuela_id SMALLINT UNSIGNED NULL,
  estado_documentos ENUM('Pendiente','Aprobado','Observado') NOT NULL DEFAULT 'Pendiente',
  observacion_documentos VARCHAR(300) NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completado_en DATETIME NULL,
  UNIQUE KEY uq_postulantes_email_personal (email_personal),
  UNIQUE KEY uq_postulantes_dni (dni),
  UNIQUE KEY uq_postulantes_email (email),
  CONSTRAINT fk_postulantes_escuela FOREIGN KEY (escuela_id) REFERENCES escuelas (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pagos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  postulante_id INT UNSIGNED NOT NULL,
  referencia VARCHAR(30) NOT NULL,
  monto DECIMAL(8,2) NOT NULL,
  estado ENUM('Pendiente','Validado','Devuelto') NOT NULL DEFAULT 'Pendiente',
  metodo VARCHAR(20) NOT NULL DEFAULT 'simulado',
  pagado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pagos_referencia (referencia),
  UNIQUE KEY uq_pagos_postulante (postulante_id),
  CONSTRAINT fk_pagos_postulante FOREIGN KEY (postulante_id)
    REFERENCES postulantes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS usuarios (
  id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombres VARCHAR(80) NOT NULL,
  apellidos VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  rol ENUM('DIRECTOR','VERIFICADOR','TESORERIA','MESA_AYUDA','INSTITUCION') NOT NULL,
  cargo VARCHAR(100) NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  sesion_version INT UNSIGNED NOT NULL DEFAULT 0,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_usuarios_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS validaciones (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  postulante_id INT UNSIGNED NOT NULL,
  usuario_id SMALLINT UNSIGNED NOT NULL,
  resultado ENUM('Aprobado','Observado') NOT NULL,
  observacion VARCHAR(300) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_validaciones_postulante (postulante_id),
  CONSTRAINT fk_validaciones_postulante FOREIGN KEY (postulante_id)
    REFERENCES postulantes (id) ON DELETE CASCADE,
  CONSTRAINT fk_validaciones_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Bitácora de auditoría (RNF-09): quién hizo qué y cuándo. Sin claves foráneas para conservar
-- el historial aunque se elimine un postulante.
CREATE TABLE IF NOT EXISTS auditoria (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_tipo ENUM('SISTEMA','POSTULANTE','PERSONAL') NOT NULL,
  actor_id INT UNSIGNED NULL,
  accion VARCHAR(40) NOT NULL,
  postulante_id INT UNSIGNED NULL,
  detalle VARCHAR(300) NULL,
  ip VARCHAR(45) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_auditoria_postulante (postulante_id),
  KEY ix_auditoria_fecha (creado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ticket de postulante (RF-04): un ticket por postulante; un asiento por aula y turno.
CREATE TABLE IF NOT EXISTS tickets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(20) NOT NULL,
  postulante_id INT UNSIGNED NOT NULL,
  turno_id TINYINT UNSIGNED NOT NULL,
  aula_id SMALLINT UNSIGNED NOT NULL,
  asiento SMALLINT UNSIGNED NOT NULL,
  emitido_por SMALLINT UNSIGNED NULL,
  emitido_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tickets_codigo (codigo),
  UNIQUE KEY uq_tickets_postulante (postulante_id),
  UNIQUE KEY uq_tickets_asiento (turno_id, aula_id, asiento),
  CONSTRAINT fk_tickets_postulante FOREIGN KEY (postulante_id) REFERENCES postulantes (id) ON DELETE CASCADE,
  CONSTRAINT fk_tickets_turno FOREIGN KEY (turno_id) REFERENCES turnos (id),
  CONSTRAINT fk_tickets_aula FOREIGN KEY (aula_id) REFERENCES aulas (id),
  CONSTRAINT fk_tickets_usuario FOREIGN KEY (emitido_por) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS etapas (
  codigo CHAR(3) PRIMARY KEY,
  orden TINYINT UNSIGNED NOT NULL,
  nombre VARCHAR(80) NOT NULL,
  descripcion VARCHAR(160) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS postulante_etapas (
  postulante_id INT UNSIGNED NOT NULL,
  etapa_codigo CHAR(3) NOT NULL,
  estado ENUM('Pendiente','Confirmado','Validado') NOT NULL DEFAULT 'Pendiente',
  fecha DATE NULL,
  PRIMARY KEY (postulante_id, etapa_codigo),
  CONSTRAINT fk_pe_postulante FOREIGN KEY (postulante_id)
    REFERENCES postulantes (id) ON DELETE CASCADE,
  CONSTRAINT fk_pe_etapa FOREIGN KEY (etapa_codigo)
    REFERENCES etapas (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO etapas (codigo, orden, nombre, descripcion) VALUES
  ('P01', 1, 'Registro básico',                  'Nombres, apellidos y correo personal'),
  ('P02', 2, 'Pago de inscripción',              'Pago de inscripción simulado'),
  ('P03', 3, 'Registro completo y verificación', 'DNI, foto, escuela y revisión de documentos'),
  ('P04', 4, 'Confirmación y ticket digital',    'QR, aula, pabellón y puerta de ingreso');

INSERT IGNORE INTO turnos (id, codigo, nombre, fecha_examen, hora_apertura, hora_cierre_puertas, hora_inicio, hora_fin) VALUES
  (1, 'M', 'Turno mañana', '2027-03-21', '07:00:00', '08:30:00', '09:00:00', '11:30:00'),
  (2, 'T', 'Turno tarde',  '2027-03-21', '13:00:00', '14:30:00', '15:00:00', '17:30:00');

INSERT IGNORE INTO areas (id, codigo, nombre, turno_id) VALUES
  (1, 'A', 'Ingenierías y Ciencias', 1),
  (2, 'B', 'Ciencias de la Salud y Biológicas', 2),
  (3, 'C', 'Ciencias Económicas y Empresariales', 1),
  (4, 'D', 'Ciencias Sociales y Humanidades', 2);

INSERT IGNORE INTO escuelas (id, area_id, facultad, nombre, vacantes) VALUES
  (101, 1, 'Facultad de Ingeniería Civil',                 'Ingeniería Civil', 40),
  (102, 1, 'Facultad de Ingeniería Industrial',            'Ingeniería Industrial', 40),
  (103, 1, 'Facultad de Ingeniería Industrial',            'Ingeniería Informática', 40),
  (104, 1, 'Facultad de Ingeniería Industrial',            'Ingeniería Mecatrónica', 35),
  (105, 1, 'Facultad de Ingeniería Industrial',            'Ingeniería Agroindustrial e Industrias Alimentarias', 30),
  (106, 1, 'Facultad de Ingeniería de Minas',              'Ingeniería de Minas', 30),
  (107, 1, 'Facultad de Ingeniería de Minas',              'Ingeniería Química', 30),
  (108, 1, 'Facultad de Ingeniería de Minas',              'Ingeniería Geológica', 30),
  (109, 1, 'Facultad de Ciencias',                         'Ingeniería Electrónica y Telecomunicaciones', 30),
  (110, 1, 'Facultad de Arquitectura y Urbanismo',         'Arquitectura y Urbanismo', 40),
  (111, 1, 'Facultad de Ingeniería Pesquera',              'Ingeniería Pesquera', 25),
  (112, 1, 'Facultad de Agronomía',                        'Agronomía', 30),
  (113, 1, 'Facultad de Ciencias',                         'Matemática', 20),
  (114, 1, 'Facultad de Ciencias',                         'Física', 20),
  (201, 2, 'Facultad de Medicina Humana',                  'Medicina Humana', 40),
  (202, 2, 'Facultad de Ciencias de la Salud',             'Enfermería', 35),
  (203, 2, 'Facultad de Ciencias de la Salud',             'Obstetricia', 35),
  (204, 2, 'Facultad de Ciencias de la Salud',             'Estomatología', 30),
  (205, 2, 'Facultad de Ciencias de la Salud',             'Psicología', 35),
  (206, 2, 'Facultad de Ciencias',                         'Ciencias Biológicas', 25),
  (207, 2, 'Facultad de Zootecnia',                        'Zootecnia', 25),
  (301, 3, 'Facultad de Ciencias Administrativas',         'Administración', 45),
  (302, 3, 'Facultad de Ciencias Contables y Financieras', 'Contabilidad y Finanzas', 45),
  (303, 3, 'Facultad de Economía',                         'Economía', 40),
  (304, 3, 'Facultad de Ciencias',                         'Estadística', 20),
  (401, 4, 'Facultad de Derecho y Ciencias Políticas',     'Derecho y Ciencias Políticas', 45),
  (402, 4, 'Facultad de Ciencias Sociales y Educación',    'Ciencias de la Comunicación', 35),
  (403, 4, 'Facultad de Ciencias Sociales y Educación',    'Educación', 35),
  (404, 4, 'Facultad de Ciencias Sociales y Educación',    'Historia y Geografía', 25);

INSERT IGNORE INTO aulas (id, pabellon, codigo, piso, puerta, aforo) VALUES
  (1,  'Pabellón de Ingeniería Industrial',      'IND-101', 1, 'Puerta 1 · Principal', 35),
  (2,  'Pabellón de Ingeniería Industrial',      'IND-102', 1, 'Puerta 1 · Principal', 35),
  (3,  'Pabellón de Ingeniería Industrial',      'IND-201', 2, 'Puerta 1 · Principal', 35),
  (4,  'Pabellón de Ingeniería Industrial',      'IND-202', 2, 'Puerta 1 · Principal', 35),
  (5,  'Pabellón de Ciencias',                   'CIE-101', 1, 'Puerta 1 · Principal', 35),
  (6,  'Pabellón de Ciencias',                   'CIE-102', 1, 'Puerta 1 · Principal', 35),
  (7,  'Pabellón de Ciencias',                   'CIE-201', 2, 'Puerta 1 · Principal', 35),
  (8,  'Pabellón de Economía y Administración',  'ECO-101', 1, 'Puerta 2 · Lateral', 40),
  (9,  'Pabellón de Economía y Administración',  'ECO-102', 1, 'Puerta 2 · Lateral', 40),
  (10, 'Pabellón de Economía y Administración',  'ECO-201', 2, 'Puerta 2 · Lateral', 40),
  (11, 'Pabellón de Ciencias de la Salud',       'SAL-101', 1, 'Puerta 3 · Ciencias de la Salud', 30),
  (12, 'Pabellón de Ciencias de la Salud',       'SAL-102', 1, 'Puerta 3 · Ciencias de la Salud', 30),
  (13, 'Pabellón de Derecho y Ciencias Políticas', 'DER-101', 1, 'Puerta 2 · Lateral', 40),
  (14, 'Pabellón de Derecho y Ciencias Políticas', 'DER-102', 1, 'Puerta 2 · Lateral', 40);
