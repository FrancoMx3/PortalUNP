const { MIME } = require('../models/documento');
const { iniciarSesionPersonal, leerToken, cerrarCookies, DURACION } = require('../security/session');
const { eventosNulos } = require('../services/eventosService');

function crearControladorAdministracion(adminService, sesionService, eventos = eventosNulos, monitoreo = null) {
  function evento(req, accion, postulanteId, detalle) {
    return eventos.registrar({
      actorTipo: 'PERSONAL',
      actorId: req.personal ? req.personal.id : null,
      accion,
      postulanteId: postulanteId ? Number(postulanteId) : null,
      detalle,
      ip: req.ip
    });
  }

  return {
    iniciarSesion: async (req, res) => {
      const email = req.body && req.body.email;
      try {
        const resultado = await adminService.iniciarSesion(email, req.body && req.body.password);
        iniciarSesionPersonal(res, resultado.id, resultado.version);
        await eventos.registrar({ actorTipo: 'PERSONAL', actorId: resultado.id, accion: 'SESION_PERSONAL_INICIO', ip: req.ip });
        res.json(resultado.usuario);
      } catch (error) {
        if (error.status === 401) {
          await eventos.registrar({
            actorTipo: 'SISTEMA', accion: 'SESION_PERSONAL_FALLIDA', detalle: String(email || '').slice(0, 120), ip: req.ip
          });
        }
        throw error;
      }
    },

    cerrarSesion: async (req, res) => {
      const datos = leerToken(req.cookies && req.cookies[DURACION.personal.cookie], 'personal');
      if (datos) {
        await sesionService.cerrarSesionPersonal(datos.id);
        await eventos.registrar({ actorTipo: 'PERSONAL', actorId: datos.id, accion: 'SESION_PERSONAL_CIERRE', ip: req.ip });
      }
      cerrarCookies(res, 'personal');
      res.json({ ok: true });
    },

    perfil: async (req, res) => {
      res.json(adminService.perfilUsuario(req.personal));
    },

    listarPostulantes: async (req, res) => {
      res.json(await adminService.listarPostulantes(req.personal, {
        texto: String(req.query.q || '').trim().slice(0, 60),
        estado: String(req.query.estado || ''),
        area: String(req.query.area || ''),
        pagina: req.query.pagina
      }));
    },

    detallePostulante: async (req, res) => {
      res.json(await adminService.detallePostulante(req.personal, req.params.id));
    },

    obtenerDocumento: async (req, res) => {
      const archivo = await adminService.obtenerDocumento(req.personal, req.params.id, req.params.tipo);
      await evento(req, 'DOCUMENTO_VISTO', req.params.id, req.params.tipo);
      res.type(MIME[archivo.tipo] || 'application/octet-stream');
      res.set('Cache-Control', 'private, no-store');
      res.send(archivo.buffer);
    },

    darDeBaja: async (req, res) => {
      const { devolucion } = await adminService.darDeBaja(req.personal, req.params.id);
      await evento(req, 'BAJA_DOCUMENTAL', req.params.id, 'Límite de reenvíos');
      if (devolucion) {
        await evento(req, 'PAGO_DEVUELTO', req.params.id, `${devolucion.referencia} · S/ ${devolucion.monto.toFixed(2)}`);
      }
      res.json({ ok: true, devolucion });
    },

    verificarDocumentos: async (req, res) => {
      const resultado = await adminService.verificarDocumentos(req.personal, req.params.id, req.body || {});
      await evento(req, resultado.resultado === 'Aprobado' ? 'DOCUMENTOS_APROBADOS' : 'DOCUMENTOS_OBSERVADOS',
        req.params.id, resultado.resultado === 'Observado' ? String(req.body.observacion || '').slice(0, 200) : null);
      if (resultado.ticket) await evento(req, 'TICKET_EMITIDO', req.params.id, resultado.ticket.codigo);
      res.json(resultado);
    },

    emitirTicket: async (req, res) => {
      const ticket = await adminService.emitirTicket(req.personal, req.params.id);
      await evento(req, 'TICKET_EMITIDO', req.params.id, ticket.codigo);
      res.status(201).json(ticket);
    },

    anularTicket: async (req, res) => {
      const motivo = String((req.body && req.body.motivo) || '').trim().slice(0, 200);
      const ticket = await adminService.anularTicket(req.personal, req.params.id, motivo);
      await evento(req, 'TICKET_ANULADO', req.params.id, `${ticket.codigo}: ${motivo}`);
      res.json({ ok: true });
    },

    restablecerContrasena: async (req, res) => {
      const resultado = await adminService.restablecerContrasena(req.personal, req.params.id);
      await evento(req, 'CONTRASENA_RESTABLECIDA', req.params.id, null);
      res.json(resultado);
    },

    reportes: async (req, res) => {
      res.json(await adminService.reportes(req.personal, req.query));
    },

    exportarCsv: async (req, res) => {
      const { total, csv } = await adminService.exportarCsv(req.personal, req.query);
      await evento(req, 'EXPORTACION', null, `${total} postulantes`);
      res.type('text/csv; charset=utf-8');
      res.set('Content-Disposition', 'attachment; filename="postulantes_admision_2027-II.csv"');
      res.send(csv);
    },

    monitoreo: async (req, res) => {
      if (!monitoreo) return res.status(404).json({ error: 'Monitoreo no disponible.' });
      res.json(await monitoreo.estado({ limite: req.query.limite, nivel: req.query.nivel }));
    },

    auditoria: async (req, res) => {
      res.json(await adminService.auditoria(req.personal, req.query.limite));
    }
  };
}

module.exports = crearControladorAdministracion;
