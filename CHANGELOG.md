# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versiones [SemVer](https://semver.org/lang/es/).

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
