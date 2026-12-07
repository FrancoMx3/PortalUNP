# PortalUNP · Portal de Admisión de la Universidad Nacional de Piura

Sistema web para el proceso de admisión: registro del postulante en tres pasos, pago simulado, verificación de documentos por el personal de Admisión y emisión del ticket digital con QR.

Proyecto del curso **Integrador I: Sistemas Software** (UTP, sede Piura). Los datos institucionales (escuelas, aulas, turnos y montos) son **simulados** a partir de información pública de la UNP.

PortalUNP 1.2.1 se publica en Elastic Beanstalk con RDS MySQL y CloudFront. [Abrir PortalUNP](https://d2yziglyitvr48.cloudfront.net/) · [Consultar la salud del servicio](https://d2yziglyitvr48.cloudfront.net/api/salud).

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
| Pruebas de software | `tests/` y el ensayo de recuperación con MySQL en `.github/workflows/ci.yml` | `npm test` · `npm run test:cobertura` · pestaña **Actions** de GitHub |
| Seguridad | `server/security/` (cabeceras, sesión, permisos) · `server/middleware/limiters.js` · `server/infrastructure/almacenamientoArchivos.js` · `tests/seguridad.test.js` | `npm audit --omit=dev` · cabeceras de cualquier respuesta (F12 › Red) · roles en `admin.html` |
| Empaquetado | `scripts/empaquetar.js` · `Procfile` · `.ebextensions/` · `.platform/` | `npm run empaquetar` → `dist/portalunp-v1.2.1.zip` · artefacto `portalunp-aws` en Actions |
| Despliegue | `.ebextensions/01_entorno.config` · `server/config.js` · `server/db/inicializar.js` | URL de CloudFront · `GET /api/salud` |
| Monitoreo | `server/infrastructure/logger.js` · `server/services/monitoreoService.js` · `server/services/saludService.js` | `admin.html` › pestaña **Monitoreo** (Dirección) · `/api/salud` · CloudWatch Logs |

## Respaldo diario y recuperación

El responsable de operaciones mantiene una sola instancia de `npm run respaldo:cron` en el equipo de respaldo. El proceso debe permanecer activo y el equipo encendido. El cron predeterminado `0 2 * * *` se ejecuta a las 02:00 de **America/Lima**. Cada copia recoge el esquema, los datos y los documentos de MySQL en una transacción consistente. Los archivos se cifran con AES-256-GCM. Tras una copia correcta se retiran las copias de más de siete días de su directorio.

1. Instala las dependencias con `npm ci` y los clientes de MySQL `mysql` y `mysqldump`. Añade las herramientas al PATH o define `MYSQL_BIN` con la ruta absoluta a su carpeta. Configura una base MySQL **local** con `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` y `ALMACENAMIENTO=bd`.
2. Define `RESPALDO_DIR` como ruta absoluta a una carpeta privada, exclusiva para esta base y fuera del repositorio. Para tolerar la pérdida del equipo, utiliza un segundo medio físico disponible y con acceso restringido. Genera una clave de respaldo con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` y configura el valor como `RESPALDO_CLAVE`. Custodia esa clave, `ARCHIVOS_CLAVE` y el secreto de firma en un gestor de contraseñas separado del medio de respaldo. La recuperación necesita las claves vigentes al crear la copia.
3. Inicia `npm run respaldo:cron`. En una instalación permanente configura el supervisor del equipo para iniciarlo al arrancar, con el directorio del proyecto como carpeta de trabajo. Revisa cada mañana el evento JSON `RESPALDO_OK` y su fecha. Si falta o aparece `RESPALDO_ERROR`, revisa MySQL, espacio y permisos, ejecuta `npm run respaldo:crear` y confirma el nuevo identificador.
4. Ante un incidente conserva la base de origen y detén las escrituras de la aplicación. Elige la última copia íntegra y ejecuta `npm run respaldo:restaurar -- ID_DE_COPIA portalunp_rec_validacion`. El esquema indicado debe ser nuevo. La herramienta autentica el archivo antes de crear el destino y revierte una importación fallida. Comprueba el número de registros, un pago y la apertura de un documento con su clave. Solo después de validarlo, configura la aplicación con el esquema recuperado y reanuda las escrituras.
5. Ejecuta `npm run respaldo:verificar` para ensayar en esquemas temporales con datos ficticios. Requiere un usuario de MySQL local autorizado a crear y eliminar esquemas de ensayo. El cron de prueba se dispara cada dos segundos. El ensayo comprueba la caducidad de una copia antigua, la recuperación de 14 tablas, dos postulantes, un pago y un documento descifrado. También comprueba el rechazo de una copia alterada y de un destino ocupado. Los esquemas y archivos de ensayo se eliminan al finalizar.

Con una ejecución diaria correcta, la pérdida de datos entre copias puede alcanzar 24 horas. El responsable repite el ensayo después de cambios de esquema o claves. Para probar este procedimiento utiliza la base local con documentos en MySQL. El modo de almacenamiento en disco necesita un respaldo adicional de la carpeta de documentos.

### Copiar desde RDS y comprobar la recuperación

**Origen.** Ejecuta el script en un equipo con conectividad privada ya disponible hacia RDS, Node.js 22, las dependencias del proyecto y un cliente de volcado. El programador `node-cron` se instala con las dependencias de producción. Comprueba con `mysqldump --version` o `mariadb-dump --version` qué cliente está instalado. Usa un directorio de copias exclusivo para este origen. La misma instancia de la web puede ser reemplazada en un despliegue; conserva una copia cifrada fuera de ella. Antes de programar lecturas, almacenamiento o transferencias en AWS, verifica su cobertura en la cuenta.

Guarda en un archivo privado fuera del repositorio (por ejemplo `$HOME/.portalunp-rds.env`, permiso 600 en Linux) estas variables. Sustituye los valores de ejemplo. La CA debe ser el paquete oficial de RDS, legible y persistente. Usa una cuenta con permisos de lectura del esquema suficientes para el cliente de volcado.

```dotenv
DB_HOST=ENDPOINT_PRIVADO_DE_RDS
DB_PORT=3306
DB_NAME=portal_unp
DB_USER=USUARIO_DE_RESPALDO
DB_PASSWORD=CONTRASENA_DE_MYSQL
DB_SSL=si
ALMACENAMIENTO=bd
RESPALDO_ORIGEN=rds
RESPALDO_CLIENTE=mariadb
RESPALDO_CA=/ruta/privada/global-bundle.pem
RESPALDO_DIR=/ruta/privada/copias-portalunp-rds
RESPALDO_CLAVE=CLAVE_DE_64_CARACTERES_HEXADECIMALES
```

Selecciona `RESPALDO_CLIENTE=mysql` si utilizas Oracle MySQL. Ambos clientes verifican el certificado y el nombre DNS del servidor. Usa una sesión dedicada sin variables de conexión heredadas. Desde la raíz de la copia operativa del proyecto:

```bash
node --env-file="$HOME/.portalunp-rds.env" scripts/respaldo.js crear
node --env-file="$HOME/.portalunp-rds.env" scripts/respaldo.js cron
```

El primer comando debe emitir `RESPALDO_OK` con el identificador de la carpeta que contiene `datos.enc` y `formato.json`. El segundo permanece activo, emite `CRON_INICIADO` y genera un nuevo `RESPALDO_OK` a las 02:00 de Lima. Para operación diaria usa una sola instancia del proceso bajo un supervisor que reinicie al arrancar el equipo y conserve su salida. Para acreditar una ejecución programada conserva ambos eventos y comprueba que la carpeta de esa ejecución existe. El mensaje de inicio por sí solo acredita únicamente el arranque. Para ensayar inmediatamente con datos ficticios usa `npm run respaldo:verificar` contra MySQL local.

**Restauración de prueba.** Transfiere únicamente la carpeta de la copia cifrada a un equipo con MySQL local. Lleva la clave por separado. Prepara otro archivo privado con `RESPALDO_ORIGEN=local`, `DB_HOST=127.0.0.1`, puerto y credenciales del MySQL **de ese equipo**, `DB_NAME=portal_unp`, `ALMACENAMIENTO=bd`, el directorio padre de la copia y la misma `RESPALDO_CLAVE`. Instala el cliente de importación correspondiente al volcado (`mysql` o `mariadb`). El destino debe ser un esquema nuevo.

```bash
node --env-file="$HOME/.portalunp-local.env" scripts/respaldo.js restaurar ID_DE_LA_COPIA portalunp_rec_exposicion
```

Conserva el evento `RESTAURACION_OK`. En el esquema recuperado compara el número de tablas, postulantes y pagos con los del momento de la copia. Abre un documento ficticio con una instancia local de la aplicación apuntada al esquema recuperado y con la `ARCHIVOS_CLAVE` original. Este procedimiento comprueba una copia lógica de RDS en un destino local. Los snapshots administrados de RDS tienen su propio calendario y retención.

## Identidad y revisión de documentos

En Registro, el postulante introduce su DNI de ocho dígitos. Al completar el último dígito, el navegador solicita la consulta al backend; el servidor hace un `GET` a Decolecta (`/v1/reniec/dni?numero=…`) con `DECOLECTA_TOKEN` y nunca entrega el token al cliente. Cuando el número coincide con `document_number`, el backend devuelve nombres y apellidos en campos de solo lectura con un comprobante de 15 minutos. Si no se recuperan datos o el servicio no está disponible, habilita el ingreso manual; el personal debe cotejarlo con el DNI presentado. Un borrador anterior que ya tenga pago puede retomar este paso con la misma cookie de registro.

La primera entrega admite tres reenvíos. Cada reenvío requiere una observación anterior y al menos una imagen válida. El cuarto envío se puede aprobar o dar de baja desde **Postulantes → detalle → Documentos** con el rol Dirección o Verificación. La baja retira la ficha del padrón activo, devuelve el pago de inscripción, conserva la auditoría e impide el acceso y una nueva inscripción con ese DNI hasta el próximo proceso. El pago pasa al estado «Devuelto» en la misma transacción que la baja, deja de sumar en la recaudación y queda registrado en la auditoría como `PAGO_DEVUELTO`. Los reenvíos históricos se cuentan a partir de la auditoría.

**Actualización del entorno existente.** Desde la versión 1.2.1 no hace falta ejecutar SQL a mano: al arrancar, el servidor aplica las migraciones idempotentes de `server/db/migraciones.js` (tabla `bajas_documentales`, estado «Devuelto» y devolución del pago de bajas anteriores) y registra cada una como `BD_MIGRACION`. `BD_MIGRAR=no` las desactiva; en ese caso ejecuta `server/db/bajas_documentales.sql` y `server/db/devolucion_pagos.sql` en la base de la aplicación (ambos admiten ejecuciones repetidas) y compruébalo con `SELECT estado, COUNT(*) AS pagos, SUM(monto) AS monto FROM pagos GROUP BY estado;`. La instalación inicial mediante `npm run db:init` aplica ambos archivos. En Elastic Beanstalk carga el ZIP en el entorno existente y comprueba Registro, el detalle de Documentos, Reportes y la salud pública. Cada versión publicada lleva su etiqueta SemVer en `main` (`v1.2.0`, `v1.2.1`).

## Consulta institucional y reportes

El perfil `INSTITUCION` abre directamente **Reportes**. Puede consultar totales por área, escuela y estado. El detalle personal, las operaciones de escritura, la recaudación y el CSV requieren otros permisos. Sobre una instalación 1.1.0, ejecuta `npm run db:init` para ampliar el campo de roles y conservar los usuarios. Para habilitar una cuenta de consulta usa `npm run usuario:crear -- --email consulta@unp.edu.pe --rol INSTITUCION --nombres Consulta --apellidos Institucional`.

Las fechas **Alta desde** y **Alta hasta** seleccionan los postulantes según el día de alta en el calendario de la sesión MySQL. Ambos extremos son inclusivos. Los pagos y los estados pertenecen a ese grupo de postulantes. La recaudación suma solo los pagos de los postulantes inscritos, con registro completo y sin baja (S/ 400 por inscrito). Los pagos de registros sin completar aparecen aparte en **Pagos sin registro completo** y **Monto sin registro completo**; los pagos devueltos por baja, en **Pagos devueltos** y **Monto devuelto**. Dirección y Tesorería pueden exportar los registros completos del mismo período. La ocupación de aulas muestra los asientos asignados actualmente.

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
| `PORT` | Puerto HTTP de Node (3000 en local; Elastic Beanstalk usa 8080) |
| `PROCESO_CODIGO` | Convocatoria activa (`2027II` por defecto). Cambiar al abrir el siguiente proceso. |
| `NODE_ENV` | `production` en AWS |
| `JWT_SECRET` | Firma de sesiones y tickets (mínimo 32 caracteres) |
| `ARCHIVOS_CLAVE` | Clave AES-256 de las imágenes (64 caracteres hexadecimales; obligatoria en producción) |
| `DECOLECTA_TOKEN` | Token Bearer privado para `https://api.decolecta.com/v1/reniec/dni`; se configura como secreto de entorno, nunca en el frontend ni en Git |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL. En Elastic Beanstalk se usan las `RDS_*` que crea el entorno |
| `DB_SSL` | `si`: conexión cifrada con Amazon RDS |
| `ALMACENAMIENTO` | `disco` (local) o `bd` (imágenes cifradas en MySQL; usado en AWS) |
| `BD_INICIALIZAR` | `si`: crea las tablas al arrancar si no existen |
| `BD_MIGRAR` | Aplica al arrancar las migraciones idempotentes del esquema existente (por defecto; `no` las desactiva) |
| `USUARIOS_DEMO` | `si`: crea los 4 usuarios de prueba |
| `HTTPS` | `si`: cookies `Secure`, HSTS y `upgrade-insecure-requests` |
| `TRUST_PROXY` | Número de proxies delante de Node (2 con CloudFront + Nginx) |
| `BASE_URL` | URL pública usada en el QR del ticket |
| `RESPALDO_DIR`, `RESPALDO_CLAVE`, `RESPALDO_CRON`, `RESPALDO_ORIGEN` | Respaldo diario cifrado; se configuran en un archivo privado del equipo de respaldo (ver «Respaldo diario y recuperación») |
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
