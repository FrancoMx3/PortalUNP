const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const limiters = require('../middleware/limiters');

function crearRutasAdministracion(controlador, { requirePersonal, requirePermiso }) {
  const router = express.Router();
  const id = '/postulantes/:id(\\d+)';
  router.post('/admin/login', limiters.loginPersonal, asyncHandler(controlador.iniciarSesion));
  router.post('/admin/logout', asyncHandler(controlador.cerrarSesion));
  router.use('/admin', requirePersonal);
  router.get('/admin/me', asyncHandler(controlador.perfil));
  router.get('/admin/postulantes', requirePermiso('ver_postulantes'), asyncHandler(controlador.listarPostulantes));
  router.delete(`/admin${id}`, requirePermiso('verificar_documentos'), asyncHandler(controlador.darDeBaja));
  router.get(`/admin${id}`, requirePermiso('ver_postulantes'), asyncHandler(controlador.detallePostulante));
  router.get(`/admin${id}/documentos/:tipo`, requirePermiso('ver_documentos'), asyncHandler(controlador.obtenerDocumento));
  router.post(`/admin${id}/verificacion`, requirePermiso('verificar_documentos'), asyncHandler(controlador.verificarDocumentos));
  router.post(`/admin${id}/ticket`, requirePermiso('emitir_ticket'), asyncHandler(controlador.emitirTicket));
  router.delete(`/admin${id}/ticket`, requirePermiso('anular_ticket'), asyncHandler(controlador.anularTicket));
  router.post(`/admin${id}/restablecer-contrasena`, requirePermiso('restablecer_contrasena'),
    asyncHandler(controlador.restablecerContrasena));
  router.get('/admin/reportes', requirePermiso('ver_reportes'), asyncHandler(controlador.reportes));
  router.get('/admin/reportes/postulantes.csv', requirePermiso('exportar'), asyncHandler(controlador.exportarCsv));
  router.get('/admin/auditoria', requirePermiso('ver_auditoria'), asyncHandler(controlador.auditoria));
  router.get('/admin/monitoreo', requirePermiso('ver_auditoria'), asyncHandler(controlador.monitoreo));
  return router;
}

module.exports = crearRutasAdministracion;
