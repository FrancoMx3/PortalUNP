# PortalUNP · Portal de Admisión de la Universidad Nacional de Piura

Sistema web para el proceso de admisión: registro del postulante en tres pasos, pago simulado, verificación de documentos por el personal de Admisión y emisión del ticket digital con QR.

Proyecto del curso **Integrador I: Sistemas Software** (UTP, sede Piura). Los datos institucionales (escuelas, aulas, turnos y montos) son **simulados** a partir de información pública de la UNP.

El repositorio contiene la versión 1.2.0. La demostración pública ejecuta la versión 1.1.0 con Elastic Beanstalk, RDS MySQL y CloudFront. [Abrir PortalUNP](https://d2yziglyitvr48.cloudfront.net/) · [Consultar la salud del servicio](https://d2yziglyitvr48.cloudfront.net/api/salud).

## Integrantes y responsabilidades

| Integrante | Módulo a cargo |
| --- | --- |
| Tavara García Jesús | Área, escuela y turno del examen (RF-05) |
| Rivas Rivas Ricardo Emmanuel | Seguridad: cabeceras, sesiones, cifrado y correcciones del reporte de seguridad |
| Jaramillo Nuñez Ivan Yamil | Ticket digital con QR y verificación pública (RF-04) |
| Mendoza Mendoza Franco Manuel | Logs, monitoreo, empaquetado, despliegue en AWS y versionado |
| Alvarado Facundo Alain Emanuel | Panel administrativo, roles, verificación de documentos y reportes (RF-07, RF-08, RF-13) |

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
| Pruebas de software | `tests/` (8 archivos, 39 pruebas) · `.github/workflows/ci.yml` | `npm test` · `npm run test:cobertura` · pestaña **Actions** de GitHub |
| Seguridad | `server/security/` (cabeceras, sesión, permisos) · `server/middleware/limiters.js` · `server/infrastructure/almacenamientoArchivos.js` · `tests/seguridad.test.js` | `npm audit --omit=dev` · cabeceras de cualquier respuesta (F12 › Red) · roles en `admin.html` |
| Empaquetado | `scripts/empaquetar.js` · `Procfile` · `.ebextensions/` · `.platform/` | `npm run empaquetar` → `dist/portalunp-v1.2.0.zip` · artefacto `portalunp-aws` en Actions |
| Despliegue | `.ebextensions/01_entorno.config` · `server/config.js` · `server/db/inicializar.js` | URL de CloudFront · `GET /api/salud` |
| Monitoreo | `server/infrastructure/logger.js` · `server/services/monitoreoService.js` · `server/services/saludService.js` | `admin.html` › pestaña **Monitoreo** (Dirección) · `/api/salud` · CloudWatch Logs |

## Respaldo diario y recuperación

El responsable de operaciones mantiene una sola instancia de `npm run respaldo:cron` en el equipo de respaldo. El proceso debe permanecer activo y el equipo encendido. El cron predeterminado `0 2 * * *` se ejecuta a las 02:00 de **America/Lima**. Cada copia recoge el esquema, los datos y los documentos de MySQL en una transacción consistente. Los archivos se cifran con AES-256-GCM. Tras una copia correcta se retiran las copias de más de siete días de su directorio.

1. Instala las dependencias con `npm ci` y los clientes de MySQL `mysql` y `mysqldump`. Añade las herramientas al PATH o define `MYSQL_BIN` con la ruta absoluta a su carpeta. Configura una base MySQL **local** con `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` y `ALMACENAMIENTO=bd`.
2. Define `RESPALDO_DIR` como ruta absoluta a una carpeta privada, exclusiva para esta base y fuera del repositorio. Para tolerar la pérdida del equipo, utiliza un segundo medio físico disponible y con acceso restringido. Genera una clave de respaldo con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` y configura el valor como `RESPALDO_CLAVE`. Custodia esa clave, `ARCHIVOS_CLAVE` y el secreto de firma en un gestor de contraseñas separado del medio de respaldo. La recuperación necesita las claves vigentes al crear la copia.
3. Inicia `npm run respaldo:cron`. En una instalación permanente configura el supervisor del equipo para iniciarlo al arrancar, con el directorio del proyecto como carpeta de trabajo. Revisa cada mañana el evento JSON `RESPALDO_OK` y su fecha. Si falta o aparece `RESPALDO_ERROR`, revisa MySQL, espacio y permisos, ejecuta `npm run respaldo:crear` y confirma el nuevo identificador.
4. Ante un incidente conserva la base de origen y detén las escrituras de la aplicación. Elige la última copia íntegra y ejecuta `npm run respaldo:restaurar -- ID_DE_COPIA portalunp_rec_validacion`. El esquema indicado debe ser nuevo. La herramienta autentica el archivo antes de crear el destino y revierte una importación fallida. Comprueba el número de registros, un pago y la apertura de un documento con su clave. Solo después de validarlo, configura la aplicación con el esquema recuperado y reanuda las escrituras.
5. Ejecuta `npm run respaldo:verificar` para ensayar en esquemas temporales con datos ficticios. Requiere un usuario de MySQL local autorizado a crear y eliminar esquemas de ensayo. El cron de prueba se dispara cada dos segundos. El ensayo comprueba la caducidad de una copia antigua, la recuperación de 13 tablas, dos postulantes, un pago y un documento descifrado. También comprueba el rechazo de una copia alterada y de un destino ocupado. Los esquemas y archivos de ensayo se eliminan al finalizar.

Con una ejecución diaria correcta, la pérdida de datos entre copias puede alcanzar 24 horas. El responsable repite el ensayo después de cambios de esquema o claves. Para probar este procedimiento utiliza la base local con documentos en MySQL. El modo de almacenamiento en disco necesita un respaldo adicional de la carpeta de documentos.

## Consulta institucional y reportes

El perfil `INSTITUCION` abre directamente **Reportes**. Puede consultar totales por área, escuela y estado. El detalle personal, las operaciones de escritura, la recaudación y el CSV requieren otros permisos. Sobre una instalación 1.1.0, ejecuta `npm run db:init` para ampliar el campo de roles y conservar los usuarios. Para habilitar una cuenta de consulta usa `npm run usuario:crear -- --email consulta@unp.edu.pe --rol INSTITUCION --nombres Consulta --apellidos Institucional`.

Las fechas **Alta desde** y **Alta hasta** seleccionan los postulantes según el día de alta en el calendario de la sesión MySQL. Ambos extremos son inclusivos. Los pagos y los estados pertenecen a ese grupo de postulantes. Dirección y Tesorería pueden exportar los registros completos del mismo período. La ocupación de aulas muestra los asientos asignados actualmente.

## Usuarios de prueba del personal

Se crean con `npm run db:init` fuera de producción, o en AWS con `USUARIOS_DEMO=si`.

| Usuario | Correo | Contraseña | Rol |
| --- | --- | --- | --- |
| Alain Emanuel Alvarado Facundo | aalvarado@unp.edu.pe | `Direccion#2027` | Dirección de Admisión (todos los permisos, incluye Monitoreo) |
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
scripts/        empaquetado, respaldos y ensayos de recuperación
.ebextensions/  .platform/  Procfile   configuración de Elastic Beanstalk
.github/workflows/ci.yml               integración continua
```

## Versionado

`main` contiene el código de entrega y `develop` reúne los cambios en integración. El historial de versiones identifica los hitos y la funcionalidad de cada entrega. [Registro de cambios](CHANGELOG.md).
