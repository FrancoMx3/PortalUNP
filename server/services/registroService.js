const { MENSAJE_BLOQUEO } = require('../models/bajaDocumental');
const ApplicationError = require('../models/applicationError');
const {
  generarCorreoInstitucional,
  generarReferenciaPago,
  normalizarDatosBasicos,
  validarDatosBasicos,
  normalizarDatosCompletos
} = require('../models/postulante');

// Mensajes iguales para cualquier motivo: no revelan si un correo o DNI ya está registrado.
const MENSAJE_CORREO_NO_DISPONIBLE =
  'No se pudo continuar con ese correo. Si ya tienes una cuenta, inicia sesión con tu correo institucional o acércate a Mesa de ayuda.';
const MENSAJE_DATOS_NO_DISPONIBLES =
  'No se pudo completar el registro con esos datos. Si ya tienes una cuenta, inicia sesión o acércate a Mesa de ayuda.';

function primerCampo(campos) {
  return Object.values(campos)[0];
}

function crearServicioRegistro({
  postulanteDAO,
  pagoDAO,
  catalogoDAO,
  perfilService,
  almacenamiento,
  hasher,
  montoInscripcion,
  fechaActual = () => new Date(),
  randomInt
}) {
  async function validarDniDisponible(dni) {
    if (typeof dni !== 'string' || !/^\d{8}$/.test(dni)) throw new ApplicationError(400, 'El DNI debe tener ocho dígitos.');
    if (await postulanteDAO.estaBloqueado(dni)) throw new ApplicationError(403, MENSAJE_BLOQUEO);
  }

  async function registrarBasico(body, idRegistro) {
    const datos = normalizarDatosBasicos(body);
    const campos = validarDatosBasicos(datos);
    if (primerCampo(campos)) {
      throw new ApplicationError(400, primerCampo(campos), { campos });
    }

    await validarDniDisponible(datos.dni);
    const nombres = datos.nombres;
    const apellidos = datos.apellidos;
    let previo;
    let id;

    try {
      previo = await postulanteDAO.buscarPorCorreoPersonal(datos.emailPersonal);
      if (!previo) {
        id = await postulanteDAO.crearBorrador(nombres, apellidos, datos.emailPersonal, datos.dni);
      } else if (previo.registro_completo) {
        throw new ApplicationError(409, MENSAJE_CORREO_NO_DISPONIBLE);
      } else {
        const esPropietario = Number(idRegistro) === Number(previo.id);
        if (!esPropietario || (previo.dni && previo.dni !== datos.dni)) {
          throw new ApplicationError(409, MENSAJE_CORREO_NO_DISPONIBLE);
        }
        id = previo.id;
        await postulanteDAO.actualizarBorrador(id, nombres, apellidos, datos.dni);
      }
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        throw new ApplicationError(409, MENSAJE_CORREO_NO_DISPONIBLE);
      }
      throw error;
    }

    const pago = await pagoDAO.buscarPagoValidado(id);
    return { id, status: previo ? 200 : 201, pagado: Boolean(pago) };
  }

  async function registrarPago(id) {
    const postulante = await postulanteDAO.buscarDatosRegistro(id);
    if (!postulante) {
      throw new ApplicationError(401, 'Tu registro expiró. Vuelve a empezar desde el paso 1.');
    }
    if (postulante.registro_completo) {
      throw new ApplicationError(409, 'Tu registro ya está completo.');
    }

    let pago = await pagoDAO.buscarPagoValidado(id);
    for (let intento = 0; !pago && intento < 5; intento += 1) {
      try {
        const referencia = generarReferenciaPago(fechaActual(), randomInt);
        await pagoDAO.registrarPagoValidado(id, referencia, montoInscripcion);
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
      }
      pago = await pagoDAO.buscarPagoValidado(id);
    }
    if (!pago) throw new Error('No se pudo registrar el pago.');
    return pago;
  }

  async function completarRegistro({ id, body, files }) {
    const borrador = await postulanteDAO.buscarDatosRegistro(id);
    if (!borrador) {
      throw new ApplicationError(401, 'Tu registro expiró. Vuelve a empezar desde el paso 1.');
    }
    if (borrador.registro_completo) {
      throw new ApplicationError(409, 'Tu registro ya está completo. Inicia sesión.');
    }
    if (!(await pagoDAO.buscarPagoValidado(id))) {
      throw new ApplicationError(403, 'Primero debes completar el pago de inscripción.');
    }

    if (!borrador.dni) throw new ApplicationError(428, 'Retoma el paso 1 para consultar tu DNI. Tu pago se conserva.');
    const { datos, campos, imagenes } = normalizarDatosCompletos({ ...body, dni: borrador.dni }, files);
    if (primerCampo(campos)) {
      throw new ApplicationError(400, primerCampo(campos), { campos });
    }

    if (!(await catalogoDAO.buscarEscuela(datos.escuelaId))) {
      throw new ApplicationError(400, 'La escuela profesional elegida no existe.', {
        campos: { escuela: 'Elige una escuela profesional de la lista.' }
      });
    }

    await validarDniDisponible(datos.dni);
    const titular = await postulanteDAO.buscarPorDNI(datos.dni);
    if (titular && Number(titular.id) !== Number(id)) {
      throw new ApplicationError(409, MENSAJE_DATOS_NO_DISPONIBLES);
    }

    let email = generarCorreoInstitucional(borrador.nombres, borrador.apellidos, datos.dni);
    const base = email.split('@')[0];
    for (let numero = 2; await postulanteDAO.existeCorreoInstitucional(email); numero += 1) {
      email = `${base}${numero}@alumnos.unp.edu.pe`;
    }

    const archivosGuardados = [];
    const nombresArchivos = {};
    try {
      for (const [campo, imagen] of Object.entries(imagenes)) {
        const nombre = await almacenamiento.guardar(imagen.buffer, imagen.tipo);
        archivosGuardados.push(nombre);
        nombresArchivos[campo] = nombre;
      }

      const passwordHash = await hasher.hash(datos.password, 10);
      const completado = await postulanteDAO.completarRegistro(id, {
        dni: datos.dni,
        telefono: datos.telefono,
        email,
        passwordHash,
        escuelaId: datos.escuelaId,
        foto: nombresArchivos.foto,
        dniFrente: nombresArchivos.dni_frente,
        dniReverso: nombresArchivos.dni_reverso
      });
      if (!completado) {
        throw new ApplicationError(409, MENSAJE_DATOS_NO_DISPONIBLES);
      }
    } catch (error) {
      await Promise.all(archivosGuardados.map((nombre) => almacenamiento.eliminar(nombre).catch(() => {})));
      if (error.code === 'ER_DUP_ENTRY') {
        throw new ApplicationError(409, MENSAJE_DATOS_NO_DISPONIBLES);
      }
      throw error;
    }

    return { id, perfil: await perfilService.obtenerPerfil(id) };
  }

  return { validarDniDisponible, registrarBasico, registrarPago, completarRegistro };
}

module.exports = { crearServicioRegistro, MENSAJE_CORREO_NO_DISPONIBLE, MENSAJE_DATOS_NO_DISPONIBLES };
