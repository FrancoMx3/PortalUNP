const crypto = require('crypto');
const ApplicationError = require('../models/applicationError');
const { ROLES, permisosDe, tienePermiso } = require('../security/permisos');
const { PROCESO_CODIGO } = require('../config');
const { generarCodigoPostulante } = require('../models/postulante');

const TIPOS_DOCUMENTO = { foto: 'foto', dni_frente: 'dniFrente', dni_reverso: 'dniReverso' };
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

function enmascararDni(dni) {
  return dni ? `****${String(dni).slice(-4)}` : null;
}

function generarContrasenaTemporal(longitud = 10) {
  let clave = '';
  for (let i = 0; i < longitud; i += 1) clave += ALFABETO[crypto.randomInt(ALFABETO.length)];
  return clave;
}

function celdaCsv(valor) {
  let texto = valor == null ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[",;\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

function rangoRegistro({ desde, hasta } = {}) {
  for (const fecha of [desde, hasta]) {
    if (fecha === undefined) continue;
    if (typeof fecha !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(fecha)
        || !Number.isFinite(Date.parse(fecha)) || new Date(fecha).toISOString().slice(0, 10) !== fecha) {
      throw new ApplicationError(400, 'Introduce una fecha válida en formato AAAA-MM-DD.');
    }
  }
  if (desde && hasta && desde > hasta) throw new ApplicationError(400, 'La fecha inicial debe ser anterior o igual a la final.');
  return { desde, hasta };
}

function crearServicioAdministracion({
  usuarioDAO,
  adminDAO,
  auditoriaDAO,
  ticketService = null,
  almacenamiento,
  hasher,
  hashFalso,
  generarClave = generarContrasenaTemporal
}) {
  function exigir(usuario, permiso) {
    if (!usuario || !tienePermiso(usuario.rol, permiso)) {
      throw new ApplicationError(403, 'Tu rol no tiene permiso para esta acción.');
    }
  }

  function perfilUsuario(usuario) {
    return {
      id: usuario.id,
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      email: usuario.email,
      rol: usuario.rol,
      rolNombre: ROLES[usuario.rol] ? ROLES[usuario.rol].nombre : usuario.rol,
      cargo: usuario.cargo,
      permisos: permisosDe(usuario.rol)
    };
  }

  async function postulanteExistente(id) {
    const postulante = await adminDAO.buscarPostulante(Number(id));
    if (!postulante || !postulante.registroCompleto) {
      throw new ApplicationError(404, 'Postulante no encontrado.');
    }
    return postulante;
  }

  return {
    async iniciarSesion(emailRecibido, passwordRecibida) {
      const email = String(emailRecibido || '').trim().toLowerCase();
      const password = String(passwordRecibida || '');
      const usuario = await usuarioDAO.buscarCredenciales(email);
      const valido = await hasher.compare(password, usuario ? usuario.password_hash : hashFalso);
      if (!usuario || !valido) throw new ApplicationError(401, 'Correo o contraseña incorrectos.');
      const datos = await usuarioDAO.buscarPorId(usuario.id);
      return { id: usuario.id, version: Number(usuario.sesion_version) || 0, usuario: perfilUsuario(datos) };
    },

    perfilUsuario,

    async listarPostulantes(usuario, filtros) {
      exigir(usuario, 'ver_postulantes');
      const resultado = await adminDAO.listarPostulantes(filtros);
      const sensibles = tienePermiso(usuario.rol, 'ver_datos_sensibles');
      resultado.filas = resultado.filas.map((fila) => ({
        ...fila,
        codigo: generarCodigoPostulante(PROCESO_CODIGO, fila.id),
        dni: sensibles ? fila.dni : enmascararDni(fila.dni)
      }));
      return resultado;
    },

    async detallePostulante(usuario, id) {
      exigir(usuario, 'ver_postulantes');
      const p = await postulanteExistente(id);
      const sensibles = tienePermiso(usuario.rol, 'ver_datos_sensibles');
      const [validaciones, pago, ticket, historial] = await Promise.all([
        adminDAO.listarValidaciones(p.id),
        adminDAO.buscarPago ? adminDAO.buscarPago(p.id) : null,
        ticketService ? ticketService.obtenerTicket(p.id) : null,
        tienePermiso(usuario.rol, 'ver_auditoria') ? auditoriaDAO.listarPorPostulante(p.id) : null
      ]);
      return {
        postulante: {
          id: p.id,
          codigo: generarCodigoPostulante(PROCESO_CODIGO, p.id),
          nombres: p.nombres,
          apellidos: p.apellidos,
          dni: sensibles ? p.dni : enmascararDni(p.dni),
          telefono: sensibles ? p.telefono : null,
          email: p.email,
          emailPersonal: sensibles ? p.emailPersonal : null,
          convocatoria: p.convocatoria,
          modalidad: p.modalidad,
          escuela: p.escuela,
          facultad: p.facultad,
          area: p.areaCodigo ? `${p.areaCodigo} · ${p.area}` : null,
          turno: p.turno,
          reenvios: Number(p.reenvios) || 0,
          estadoDocumentos: p.estadoDocumentos,
          observacionDocumentos: p.observacionDocumentos,
          creadoEn: p.creadoEn,
          completadoEn: p.completadoEn
        },
        pago: pago && (tienePermiso(usuario.rol, 'ver_pagos') ? pago : { estado: pago.estado }),
        documentos: tienePermiso(usuario.rol, 'ver_documentos')
          ? Object.keys(TIPOS_DOCUMENTO).filter((tipo) => p[TIPOS_DOCUMENTO[tipo]])
          : [],
        validaciones,
        ticket,
        historial
      };
    },

    async obtenerDocumento(usuario, id, tipo) {
      exigir(usuario, 'ver_documentos');
      const campo = TIPOS_DOCUMENTO[tipo];
      if (!campo) throw new ApplicationError(404, 'Documento no encontrado.');
      const p = await postulanteExistente(id);
      if (!p[campo]) throw new ApplicationError(404, 'Documento no encontrado.');
      return { buffer: await almacenamiento.leer(p[campo]), tipo: almacenamiento.tipo(p[campo]) };
    },

    async verificarDocumentos(usuario, id, { resultado, observacion } = {}) {
      exigir(usuario, 'verificar_documentos');
      if (!['Aprobado', 'Observado'].includes(resultado)) {
        throw new ApplicationError(400, 'El resultado debe ser Aprobado u Observado.');
      }
      const nota = String(observacion || '').trim().slice(0, 300);
      if (resultado === 'Observado' && nota.length < 10) {
        throw new ApplicationError(400, 'Describe la observación para el postulante (mínimo 10 caracteres).');
      }
      const p = await postulanteExistente(id);
      const registrado = await adminDAO.registrarVerificacion(p.id, usuario.id, resultado, nota);
      if (!registrado) {
        throw new ApplicationError(409, 'Esta revisión ya se resolvió o el expediente alcanzó el límite de reenvíos. Actualiza el detalle.');
      }
      let ticket = null;
      let avisoTicket = null;
      if (resultado === 'Aprobado' && ticketService) {
        try {
          ticket = await ticketService.emitir(p.id, usuario.id);
        } catch (error) {
          if (!(error instanceof ApplicationError)) throw error;
          avisoTicket = error.message;
        }
      }
      return { resultado, ticket, avisoTicket };
    },

    // La baja devuelve el pago validado del postulante; la recaudación deja de contarlo.
    async darDeBaja(usuario, id) {
      exigir(usuario, 'verificar_documentos');
      const resultado = await adminDAO.darDeBaja(Number(id), usuario.id);
      if (!resultado) {
        throw new ApplicationError(409, 'La baja requiere tres reenvíos y un expediente sin aprobar.');
      }
      return { devolucion: resultado.devolucion || null };
    },

    async emitirTicket(usuario, id) {
      exigir(usuario, 'emitir_ticket');
      if (!ticketService) throw new ApplicationError(503, 'La emisión de tickets no está disponible.');
      const p = await postulanteExistente(id);
      return ticketService.emitir(p.id, usuario.id);
    },

    async anularTicket(usuario, id, motivo) {
      exigir(usuario, 'anular_ticket');
      if (!ticketService) throw new ApplicationError(503, 'La emisión de tickets no está disponible.');
      if (String(motivo || '').trim().length < 10) {
        throw new ApplicationError(400, 'Indica el motivo de la anulación (mínimo 10 caracteres).');
      }
      const p = await postulanteExistente(id);
      return ticketService.anular(p.id);
    },

    async restablecerContrasena(usuario, id) {
      exigir(usuario, 'restablecer_contrasena');
      const p = await postulanteExistente(id);
      const temporal = generarClave();
      await adminDAO.restablecerContrasena(p.id, await hasher.hash(temporal, 10));
      return { email: p.email, temporal };
    },

    async reportes(usuario, filtros) {
      exigir(usuario, 'ver_reportes');
      const rango = rangoRegistro(filtros);
      const [resumen, porArea, porEscuela, ocupacion] = await Promise.all([
        adminDAO.resumen(rango),
        adminDAO.postulantesPorArea(rango),
        adminDAO.postulantesPorEscuela(rango),
        ticketService ? ticketService.ocupacionAulas() : []
      ]);
      if (!tienePermiso(usuario.rol, 'ver_pagos')) {
        delete resumen.recaudado;
        delete resumen.devuelto;
        delete resumen.montoSinCompletar;
      }
      return { resumen, porArea, porEscuela, ocupacion };
    },

    async exportarCsv(usuario, filtros) {
      exigir(usuario, 'exportar');
      const sensibles = tienePermiso(usuario.rol, 'ver_datos_sensibles');
      const filas = await adminDAO.exportarPostulantes(rangoRegistro(filtros));
      const encabezado = ['Código', 'Apellidos', 'Nombres', 'DNI', 'Correo institucional', 'Escuela', 'Área',
        'Documentos', 'Referencia de pago', 'Monto', 'Registro completo'];
      const lineas = filas.map((f) => [
        generarCodigoPostulante(PROCESO_CODIGO, f.id), f.apellidos, f.nombres,
        sensibles ? f.dni : enmascararDni(f.dni), f.email, f.escuela, f.area, f.estadoDocumentos,
        f.referencia, f.monto, f.completadoEn
      ].map(celdaCsv).join(';'));
      return { total: filas.length, csv: '﻿' + [encabezado.join(';'), ...lineas].join('\r\n') };
    },

    async auditoria(usuario, limite) {
      exigir(usuario, 'ver_auditoria');
      return auditoriaDAO.listar(limite);
    }
  };
}

module.exports = { crearServicioAdministracion, enmascararDni, celdaCsv, generarContrasenaTemporal };
