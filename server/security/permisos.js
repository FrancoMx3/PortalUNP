// Roles del personal de la Oficina Central de Admisión y lo que cada uno puede hacer.
const PERMISOS = {
  ver_postulantes: 'Ver la lista y el detalle de postulantes',
  ver_datos_sensibles: 'Ver el DNI completo y el teléfono',
  ver_documentos: 'Ver la foto y las imágenes del DNI',
  verificar_documentos: 'Revisar documentos y dar de baja tras el último reenvío',
  emitir_ticket: 'Emitir tickets pendientes',
  anular_ticket: 'Anular un ticket emitido',
  ver_pagos: 'Ver referencia y monto de los pagos',
  ver_reportes: 'Ver reportes y estadísticas',
  exportar: 'Exportar la lista de postulantes en CSV',
  ver_auditoria: 'Ver la bitácora de auditoría',
  restablecer_contrasena: 'Restablecer la contraseña de un postulante'
};

const ROLES = {
  INSTITUCION: {
    nombre: 'Institución educativa',
    permisos: ['ver_reportes']
  },
  DIRECTOR: {
    nombre: 'Dirección de Admisión',
    permisos: Object.keys(PERMISOS)
  },
  VERIFICADOR: {
    nombre: 'Verificación de documentos',
    permisos: ['ver_postulantes', 'ver_datos_sensibles', 'ver_documentos', 'verificar_documentos']
  },
  TESORERIA: {
    nombre: 'Tesorería',
    permisos: ['ver_postulantes', 'ver_pagos', 'ver_reportes', 'exportar']
  },
  MESA_AYUDA: {
    nombre: 'Mesa de ayuda',
    permisos: ['ver_postulantes', 'restablecer_contrasena']
  }
};

function permisosDe(rol) {
  return ROLES[rol] ? ROLES[rol].permisos.slice() : [];
}

function tienePermiso(rol, permiso) {
  return permisosDe(rol).includes(permiso);
}

module.exports = { PERMISOS, ROLES, permisosDe, tienePermiso };
