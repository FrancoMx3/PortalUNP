# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versiones [SemVer](https://semver.org/lang/es/).

## [1.2.1] - 2026-12-05

### Corregido
- Reportes: la recaudación y los pagos validados cuentan solo a los postulantes inscritos (registro completo y sin baja), es decir, S/ 400 por inscrito. Antes también sumaban los pagos de registros sin completar y los de bajas cuyo pago seguía en Validado; con cinco inscritos el panel mostraba S/ 3600 en lugar de S/ 2000.
- Los documentos pendientes, aprobados y observados ya no consideran a los postulantes dados de baja.

### Agregado
- Tarjetas **Pagos sin registro completo** y **Monto sin registro completo** (el monto solo con `ver_pagos`).
- Migraciones idempotentes al arrancar (`server/db/migraciones.js`): crean `bajas_documentales` si falta, agregan el estado `Devuelto` y devuelven el pago de bajas anteriores. `BD_MIGRAR=no` las desactiva.

## [1.2.0] - 2026-12-02

### Agregado
- Consulta automática del DNI con Decolecta desde el servidor y campos manuales de respaldo cuando la API no devuelve datos o no está disponible.
- Token de Decolecta configurado mediante la variable privada `DECOLECTA_TOKEN`; no se expone al navegador.
- Revisión de hasta cuatro entregas documentales, baja administrativa por proceso y revocación de sesión.
- Devolución automática del pago de inscripción al dar de baja un expediente: el pago pasa a «Devuelto», la recaudación solo suma pagos vigentes y los reportes muestran los pagos devueltos. `server/db/devolucion_pagos.sql` actualiza los entornos existentes y devuelve los pagos de bajas anteriores.
- Perfil de consulta para instituciones educativas y migración del esquema de usuarios.
- Filtro por fecha de alta en estadísticas de inscripción, pagos, estados y exportación CSV.
- Copia diaria cifrada de MySQL local, retención de siete días y restauración en un esquema nuevo.
- Ensayo reproducible de permisos, cron, integridad y recuperación con MySQL en integración continua.

## [1.1.0] - 2026-12-02

### Agregado
- Preparación para AWS Elastic Beanstalk: `Procfile`, `.ebextensions/` (variables, salud mejorada, envío de logs a CloudWatch) y `.platform/` (tamaño máximo de subida en Nginx).
- Variables `RDS_*` de Elastic Beanstalk, conexión TLS con Amazon RDS (`DB_SSL`) e inicialización de la base al arrancar (`BD_INICIALIZAR`).
- Almacenamiento de las imágenes cifradas en MySQL (`ALMACENAMIENTO=bd`), porque el disco de la instancia no es permanente.
- Pestaña **Monitoreo** en el panel del personal y `GET /api/admin/monitoreo`: salud, solicitudes, percentil 95, errores y últimos eventos del log.
- Logs en formato JSON por consola (`LOG_FORMATO=json`) para CloudWatch Logs.
- Empaquetado con `npm run empaquetar` y flujo de integración continua en GitHub Actions (pruebas, cobertura, auditoría y paquete).
- 5 pruebas nuevas (`tests/despliegue.test.js`) y verificación de permisos del monitoreo.

### Cambiado
- `HTTPS` controla las cookies `Secure`, HSTS y `upgrade-insecure-requests`.
- Las consultas periódicas a `/api/salud` y al monitoreo solo se registran si fallan.
- Se retiraron del repositorio la guía de hosting, `LEEME.txt`, `CONTRIBUTING.md` y el informe en PDF; el README resume lo necesario.

## [1.0.1] - 2026-11-28

### Corregido
- Contraste en modo oscuro del ID de etapa (P01–P04), de los iconos de los campos de texto y de la barra de ocupación de aulas (DEF-008).

## [1.0.0] - 2026-11-28

### Agregado
- Logs estructurados en `logs/portalunp-AAAA-MM-DD.log` con inicio del sistema, conexión a MySQL, sesiones, advertencias, errores, excepciones y operaciones (S16).
- Registro de cada solicitud a la API con estado y duración.
- `GET /api/salud` para monitorear la aplicación y la base de datos.
- Guía de publicación en hosting (`docs/HOSTING.md`) y `npm run usuario:crear` para producción.
- `npm run test:cobertura`.

### Cambiado
- README con responsables por módulo, usuarios de prueba, API, seguridad y monitoreo.
- Contraste de botones y títulos en modo oscuro.
- `main` contiene la versión estable; cada versión anterior queda como etiqueta en su historial y las ramas `version2` a `version3` se retiran.

## [0.5.0] - 2026-11-28

### Agregado
- Escuela profesional en el paso 3 del registro; el área y el turno del examen se derivan de ella (RF-05).
- Catálogos simulados de turnos, áreas, 29 escuelas profesionales y 14 aulas con aforo.
- Convocatoria Admisión 2027-II con examen el domingo 21 de marzo de 2027.
- Ticket digital con código de postulante, pabellón, aula, asiento, puerta, horario y QR firmado (RF-04).
- Verificación pública del ticket en `/verificar.html` con datos mínimos.
- Panel del personal (`/admin.html`) con cuatro roles y permisos distintos (RF-07, RF-11).
- Aprobación u observación de documentos con historial de quién verificó (RF-08, RNF-09).
- Reenvío de documentos observados desde el panel del postulante.
- Reportes por área, escuela y ocupación de aulas; exportación CSV (RF-13).
- Contraseña temporal generada por Mesa de ayuda (RF-02).
- Bitácora de auditoría de sesiones, verificaciones, tickets y exportaciones.

## [0.4.0] - 2026-11-28

### Seguridad
- Cabeceras HTTP de seguridad (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy y HSTS en producción).
- El cierre de sesión invalida el token en el servidor mediante una versión de sesión por postulante.
- Mensajes iguales cuando un correo o un DNI ya están registrados.
- Imágenes del DNI y foto cifradas en disco con AES-256-GCM.
- `DB_USER` obligatorio y sin `root` en producción; script `server/db/crear_usuario_app.sql`.
- `TRUST_PROXY` para publicar detrás de un proxy.
- Escape de etapas y estados en la vista del postulante.

### Cambiado
- La ficha de registro y el comprobante de pago se generan en una vista propia para imprimir o guardar como PDF; se retiró jsPDF desde CDN.

## [0.3.0] - 2026-10-30
- Arquitectura en capas (rutas, controladores, servicios, DAO y modelos) con inyección de dependencias.
- Registro en tres pasos: datos básicos, pago simulado y verificación de identidad.
- Pruebas con `node:test`.

## [0.2.2] - 2026-10-27
- Rutas y vistas servidas por Express.

## [0.2.1] - 2026-10-27
- Integración inicial con Node.js y MySQL.

## [0.2.0] - 2026-10-25
- Reorganización de la interfaz del portal.

## [0.1.0] - 2026-10-25
- Primera versión de la interfaz estática del portal.
