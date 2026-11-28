# PortalUNP · Portal de Admisión de la Universidad Nacional de Piura

Sistema web para el proceso de admisión: registro del postulante en tres pasos, pago simulado, verificación de documentos por el personal de Admisión y emisión del ticket digital con QR.

Proyecto del curso **Integrador I: Sistemas Software** (UTP, sede Piura). Los datos institucionales (escuelas, aulas, turnos y montos) son **simulados** a partir de información pública de la UNP.

**Estado:** versión 1.0.1, desplegada en local. La publicación en un hosting está pendiente (ver [docs/HOSTING.md](docs/HOSTING.md)).

## Integrantes y responsabilidades

| Integrante | Módulo a cargo |
| --- | --- |
| Tavara García Jesús | Área, escuela y turno del examen (RF-05) |
| Rivas Rivas Ricardo Emmanuel | Seguridad: cabeceras, sesiones, cifrado y correcciones del reporte S14 |
| Jaramillo Nuñez Ivan Yamil | Ticket digital con QR y verificación pública (RF-04) |
| Mendoza Mendoza Franco Manuel | Logs, monitoreo, despliegue y versionado |
| Alvarado Facundo Aldair Emmanuel | Panel administrativo, roles, verificación de documentos y reportes (RF-07, RF-08, RF-13) |

## Tecnologías

Node.js 18 o superior · Express 4 · MySQL 8 o superior · `node:test` para las pruebas. Sin frameworks en el navegador: HTML, CSS y JavaScript.

## Puesta en marcha (local)

1. Instala las dependencias: `npm ci`.
2. Copia `.env.example` como `.env` y completa `DB_USER`, `DB_PASSWORD` y un `JWT_SECRET` aleatorio de al menos 32 caracteres.
3. Inicia MySQL y crea las tablas con datos de prueba: `npm run db:init`.
   Si vienes de la versión 0.3, usa `npm run db:reset` (borra la base y la crea de nuevo).
4. Inicia el servidor: `npm start` (o `npm run dev` para recargar al guardar).
5. Abre `http://localhost:3000` (postulante) o `http://localhost:3000/admin.html` (personal).

En PowerShell de Windows se puede usar `npm.cmd` si la política de ejecución bloquea `npm.ps1`.

### Usuarios de prueba del personal

Se crean con `npm run db:init` solo cuando `NODE_ENV` no es `production`.

| Usuario | Correo | Contraseña | Rol | Puede |
| --- | --- | --- | --- | --- |
| Aldair Emmanuel Alvarado Facundo | aalvarado@unp.edu.pe | `Direccion#2027` | Dirección de Admisión | Todo: verificar, emitir y anular tickets, reportes, exportar, auditoría, restablecer contraseñas |
| Jesús Tavara García | jtavara@unp.edu.pe | `Verifica#2027` | Verificación de documentos | Ver DNI completo y documentos; aprobar u observar |
| Ivan Yamil Jaramillo Nuñez | ijaramillo@unp.edu.pe | `Tesoreria#2027` | Tesorería | Ver pagos, reportes y recaudación; exportar CSV |
| Ricardo Emmanuel Rivas Rivas | rrivas@unp.edu.pe | `Ayuda#2027` | Mesa de ayuda | Buscar postulantes (DNI enmascarado) y generar contraseñas temporales |

## Flujo del postulante

| Etapa | Qué ocurre | Endpoint |
| --- | --- | --- |
| P01 Registro básico | Nombres, apellidos y correo personal | `POST /api/registro/basico` |
| P02 Pago | Pago simulado de S/ 400.00 (S/ 350 + S/ 50) | `POST /api/registro/pago` |
| P03 Verificación | DNI, contraseña, escuela profesional, foto y DNI; Admisión revisa los documentos | `POST /api/registro/completar` |
| P04 Ticket | Se emite al aprobar los documentos: aula, asiento, puerta, horario y QR | automático |

El área y el turno del examen se derivan de la escuela elegida. Si Admisión observa los documentos, el postulante los vuelve a enviar desde su panel (`PUT /api/me/documentos`).

## API

| Método | Ruta | Acceso |
| --- | --- | --- |
| `POST` | `/api/login`, `/api/logout` | Postulante |
| `GET` | `/api/me`, `/api/me/foto` | Postulante con sesión |
| `PUT` | `/api/me/documentos` | Postulante con documentos observados |
| `GET` | `/api/catalogos` | Público |
| `GET` | `/api/verificar?c=&f=` | Público (QR del ticket) |
| `GET` | `/api/salud` | Público (monitoreo) |
| `POST` | `/api/admin/login`, `/api/admin/logout` | Personal |
| `GET` | `/api/admin/postulantes`, `/api/admin/postulantes/:id` | `ver_postulantes` |
| `GET` | `/api/admin/postulantes/:id/documentos/:tipo` | `ver_documentos` |
| `POST` | `/api/admin/postulantes/:id/verificacion` | `verificar_documentos` |
| `POST` / `DELETE` | `/api/admin/postulantes/:id/ticket` | `emitir_ticket` / `anular_ticket` |
| `POST` | `/api/admin/postulantes/:id/restablecer-contrasena` | `restablecer_contrasena` |
| `GET` | `/api/admin/reportes`, `/api/admin/reportes/postulantes.csv` | `ver_reportes` / `exportar` |
| `GET` | `/api/admin/auditoria` | `ver_auditoria` |

## Seguridad

- Contraseñas con bcrypt; sesiones JWT en cookies `httpOnly` y `SameSite=Lax` (y `Secure` en producción).
- El cierre de sesión invalida el token en el servidor (versión de sesión).
- Cabeceras CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` y HSTS en producción.
- Foto e imágenes del DNI cifradas en disco con AES-256-GCM; nunca se sirven como archivos públicos.
- SQL parametrizado, límite de intentos de inicio de sesión y de solicitudes de registro.
- Permisos por rol en cada ruta del panel y bitácora de auditoría (quién, qué y cuándo).

## Monitoreo

- Logs en `logs/portalunp-AAAA-MM-DD.log` (una línea JSON por evento): inicio del sistema, conexión a MySQL, sesiones, advertencias, errores, excepciones y operaciones.
- `GET /api/salud` devuelve el estado de la base de datos, la memoria y el tiempo activo.

## Pruebas

`npm test` ejecuta las pruebas sin MySQL (servicios, seguridad, ticket, panel, monitoreo y la app HTTP con servicios simulados). `npm run test:cobertura` muestra además la cobertura.

## Estructura

```text
server/
  app.js, server.js, container.js, config.js
  controllers/  dao/  db/  infrastructure/  middleware/  models/  routes/  security/  services/
  views/        (portal del postulante, panel del personal, impresión y verificación)
tests/
docs/HOSTING.md
```

Las rutas conectan los endpoints con los controladores; los controladores traducen HTTP a servicios; los servicios aplican las reglas; los DAO encapsulan el SQL; `container.js` une todo con inyección de dependencias.

## Versionado

Flujo de ramas, formato de commits y etiquetas en [CONTRIBUTING.md](CONTRIBUTING.md). Historial de versiones en [CHANGELOG.md](CHANGELOG.md).
