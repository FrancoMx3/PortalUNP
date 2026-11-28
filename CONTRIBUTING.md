# Flujo de trabajo con Git

## Ramas

| Rama | Uso |
| --- | --- |
| `main` | Versión estable. Solo recibe fusiones desde `develop` cuando se publica una versión. |
| `develop` | Integración del trabajo terminado y probado. |
| `feature/<tema>` | Funcionalidad nueva, creada desde `develop` (por ejemplo `feature/ticket-digital`). |
| `fix/<tema>` | Corrección de un defecto o hallazgo de seguridad, creada desde `develop`. |

Las ramas `version2`, `version2.1`, `version2.2` y `version3` son del primer ciclo del curso. Cada una quedó marcada con su etiqueta (`v0.2.0` a `v0.3.0`), así que pueden eliminarse sin perder historial.

## Commits

Se usa el formato de Conventional Commits:

```
<tipo>(<ámbito>): <resumen en presente>
```

Tipos: `feat` (funcionalidad), `fix` (corrección), `test` (pruebas), `docs` (documentación), `refactor`, `chore` (mantenimiento), `security` (seguridad).

Ejemplos:

```
feat(ticket): emitir ticket digital con QR al aprobar documentos
fix(seguridad): invalidar la sesión al cerrar sesión
```

## Versiones y etiquetas

Las versiones siguen SemVer (`MAYOR.MENOR.PARCHE`) y se registran en `CHANGELOG.md`.
Además, cada hito del curso tiene su etiqueta: `semana13-60pct`, `semana14-70pct`, `semana15-80pct` y `semana16-monitoreo`.

## Antes de fusionar

1. `npm test` sin fallas.
2. Probar el flujo afectado con `npm start`.
3. Actualizar `CHANGELOG.md` en la sección «Sin publicar».
4. Fusionar con `git merge --no-ff` para conservar la rama en el historial.
