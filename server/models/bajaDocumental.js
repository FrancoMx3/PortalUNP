const MENSAJE_BLOQUEO = 'Tu postulación fue dada de baja por alcanzar el límite de envíos de requisitos y el pago de inscripción fue devuelto. Podrás registrarte en el próximo proceso de admisión.';
const MAX_REENVIOS = 3;
// El historial conserva también los reenvíos realizados antes de introducir el límite.
const CONTAR_REENVIOS = "(SELECT COUNT(*) FROM auditoria au WHERE au.postulante_id = p.id AND au.accion = 'DOCUMENTOS_REENVIADOS')";
module.exports = { MENSAJE_BLOQUEO, MAX_REENVIOS, CONTAR_REENVIOS };
