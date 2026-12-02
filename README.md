# PortalUNP · Portal de Admisión de la Universidad Nacional de Piura

Sistema web para el proceso de admisión: registro del postulante en tres pasos, pago simulado, verificación de documentos por el personal de Admisión y emisión del ticket digital con QR.

Proyecto del curso **Integrador I: Sistemas Software** (UTP, sede Piura). Los datos institucionales (escuelas, aulas, turnos y montos) son **simulados** a partir de información pública de la UNP.

**Versión:** 1.1.0 · **Despliegue:** AWS Elastic Beanstalk (Node.js 22, Amazon Linux 2023) + Amazon RDS for MySQL + Amazon CloudFront (HTTPS).

## Integrantes y responsabilidades

| Integrante | Módulo a cargo |
| --- | --- |
| Tavara García Jesús | Área, escuela y turno del examen (RF-05) |
| Rivas Rivas Ricardo Emmanuel | Seguridad: cabeceras, sesiones, cifrado y correcciones del reporte de seguridad |
| Jaramillo Nuñez Ivan Yamil | Ticket digital con QR y verificación pública (RF-04) |
| Mendoza Mendoza Franco Manuel | Logs, monitoreo, empaquetado, despliegue en AWS y versionado |
| Alvarado Facundo Aldair Emmanuel | Panel administrativo, roles, verificación de documentos y reportes (RF-07, RF-08, RF-13) |

## Tecnologías

Node.js 20 o superior · Express 4 · MySQL 8 · `node:test` · HTML, CSS y JavaScript sin frameworks · GitHub Actions · AWS Elastic Beanstalk, RDS, CloudFront y CloudWatch.

## Ejecución local

1. `npm ci`
2. Copia `.env.example` como `.env` y completa `DB_USER`, `DB_PASSWORD` y `JWT_SECRET` (mínimo 32 caracteres).
3. Con MySQL iniciado: `npm run db:init` (crea las tablas, los catálogos y los usuarios de prueba).
4. `npm start` y abre `http://localhost:3000` (postulante) o `http://localhost:3000/admin.html` (personal).

## Evidencias para la revisión

| Tema | Dónde verlo | Cómo comprobarlo |
| --- | --- | --- |
| Pruebas de software | `tests/` (8 archivos, 37 pruebas) · `.github/workflows/ci.yml` | `npm test` · `npm run test:cobertura` · pestaña **Actions** de GitHub |
| Seguridad | `server/security/` (cabeceras, sesión, permisos) · `server/middleware/limiters.js` · `server/infrastructure/almacenamientoArchivos.js` · `tests/seguridad.test.js` | `npm audit --omit=dev` · cabeceras de cualquier respuesta (F12 › Red) · roles en `admin.html` |
| Empaquetado | `scripts/empaquetar.js` · `Procfile` · `.ebextensions/` · `.platform/` | `npm run empaquetar` → `dist/portalunp-v1.1.0.zip` · artefacto `portalunp-aws` en Actions |
| Despliegue | `.ebextensions/01_entorno.config` · `server/config.js` · `server/db/inicializar.js` | URL de CloudFront · `GET /api/salud` |
| Monitoreo | `server/infrastructure/logger.js` · `server/services/monitoreoService.js` · `server/services/saludService.js` | `admin.html` › pestaña **Monitoreo** (Dirección) · `/api/salud` · CloudWatch Logs |

## Usuarios de prueba del personal

Se crean con `npm run db:init` fuera de producción, o en AWS con `USUARIOS_DEMO=si`.

| Usuario | Correo | Contraseña | Rol |
| --- | --- | --- | --- |
| Aldair Emmanuel Alvarado Facundo | aalvarado@unp.edu.pe | `Direccion#2027` | Dirección de Admisión (todos los permisos, incluye Monitoreo) |
| Jesús Tavara García | jtavara@unp.edu.pe | `Verifica#2027` | Verificación de documentos |
| Ivan Yamil Jaramillo Nuñez | ijaramillo@unp.edu.pe | `Tesoreria#2027` | Tesorería |
| Ricardo Emmanuel Rivas Rivas | rrivas@unp.edu.pe | `Ayuda#2027` | Mesa de ayuda |

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `NODE_ENV` | `production` en AWS |
| `JWT_SECRET` | Firma de sesiones y tickets (mínimo 32 caracteres) |
| `ARCHIVOS_CLAVE` | Clave AES-256 de las imágenes (64 caracteres hexadecimales; obligatoria en producción) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL. En Elastic Beanstalk se usan las `RDS_*` que crea el entorno |
| `DB_SSL` | `si`: conexión cifrada con Amazon RDS |
| `ALMACENAMIENTO` | `disco` (local) o `bd` (imágenes cifradas en MySQL; usado en AWS) |
| `BD_INICIALIZAR` | `si`: crea las tablas al arrancar si no existen |
| `USUARIOS_DEMO` | `si`: crea los 4 usuarios de prueba |
| `HTTPS` | `si`: cookies `Secure`, HSTS y `upgrade-insecure-requests` |
| `TRUST_PROXY` | Número de proxies delante de Node (2 con CloudFront + Nginx) |
| `BASE_URL` | URL pública usada en el QR del ticket |
| `LOG_FORMATO`, `LOG_NIVEL`, `LOG_DIR` | `json` envía cada evento a la consola (CloudWatch); los archivos van a `logs/` |

## Estructura

```text
server/
  app.js, server.js, container.js, config.js
  controllers/  dao/  db/  infrastructure/  middleware/  models/  routes/  security/  services/
  views/        portal del postulante, panel del personal, impresión y verificación del QR
tests/          pruebas automatizadas (node:test)
scripts/        empaquetado para AWS
.ebextensions/  .platform/  Procfile   configuración de Elastic Beanstalk
.github/workflows/ci.yml               integración continua
```

## Versionado

`main` contiene solo versiones estables; `develop` integra el trabajo; cada módulo o corrección se desarrolla en `feature/*` o `fix/*` y se une con `merge --no-ff`. Cada versión tiene su etiqueta SemVer (`v0.1.0` a `v1.1.0`) en `main`. Historial en [CHANGELOG.md](CHANGELOG.md).
