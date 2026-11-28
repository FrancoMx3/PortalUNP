# Guía de publicación en un hosting

**Estado actual:** el portal funciona en local (`http://localhost:3000`). La publicación en internet está **pendiente**. Esta guía describe cómo hacerla con los cambios de la versión 1.0.0.

## 1. Qué necesita el portal

| Componente | Requisito |
| --- | --- |
| Aplicación | Node.js 18 o superior; se inicia con `npm start` y escucha en `PORT` |
| Base de datos | MySQL 8 o superior, accesible desde la aplicación |
| Almacenamiento | Carpeta `uploads/` **persistente** (fotos y DNI cifrados) y, opcionalmente, `logs/` |
| HTTPS | Obligatorio en producción: la cookie de sesión es `Secure` cuando `NODE_ENV=production` |
| Monitoreo | `GET /api/salud` como verificación de salud (responde 200 si la base de datos responde) |

## 2. Variables de entorno de producción

| Variable | Valor |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | El que asigne la plataforma (normalmente lo inyecta sola) |
| `BASE_URL` | URL pública con `https://`, sin barra final. Se usa en el QR del ticket |
| `TRUST_PROXY` | `1` si la plataforma pone un proxy delante (Railway, Render, Nginx) |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | Datos de la base MySQL |
| `DB_USER`, `DB_PASSWORD` | Usuario propio de la aplicación (**no** `root`; el servidor no arranca con root en producción) |
| `JWT_SECRET` | Cadena aleatoria de 48 caracteres o más |
| `ARCHIVOS_CLAVE` | 64 caracteres hexadecimales; obligatoria en producción |
| `LOG_DIR`, `LOG_NIVEL` | `logs` e `info` |

Para generar los secretos en cualquier computadora con Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"   # JWT_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"         # ARCHIVOS_CLAVE
```

Guarda `ARCHIVOS_CLAVE` en un lugar seguro: si se pierde, las imágenes ya subidas no se pueden descifrar.

## 3. Opción A (recomendada): plataforma con Node.js y MySQL en el mismo proyecto

Plataformas como Railway permiten tener la aplicación y la base MySQL juntas. Revisa los planes vigentes de la plataforma antes de empezar.

1. Crea un proyecto nuevo y conéctalo al repositorio `FrancoMx3/PortalUNP`, rama `main`.
2. Agrega un servicio de MySQL al mismo proyecto.
3. En el servicio de la aplicación, define las variables de la sección 2 usando los datos de conexión que muestra el servicio MySQL.
4. Configura:
   - Comando de instalación: `npm ci`
   - Comando de inicio: `npm start`
   - Ruta de verificación de salud: `/api/salud`
5. Monta un **volumen persistente** en `/app/uploads` (o la ruta del proyecto + `uploads`). Sin volumen, las fotos se pierden en cada despliegue.
6. Crea las tablas una sola vez desde la consola de la plataforma: `npm run db:init`.
   Con `NODE_ENV=production` no se crean los usuarios de prueba.
7. Crea al menos un usuario de Dirección:
   ```bash
   npm run usuario:crear -- --email director@unp.edu.pe --rol DIRECTOR --nombres "Nombre" --apellidos "Apellidos" --cargo "Director de la Oficina Central de Admisión"
   ```
   La contraseña inicial se muestra una sola vez.
8. Genera el dominio público, cópialo en `BASE_URL` y vuelve a desplegar.

## 4. Opción B: servicio web + MySQL externo

Si la plataforma de la aplicación no ofrece MySQL (por ejemplo, Render), usa un MySQL administrado aparte.

1. Crea la base MySQL en el proveedor elegido y anota host, puerto, usuario y contraseña. Si exige SSL, habilítalo en el proveedor y confirma que `mysql2` se conecte.
2. Crea el servicio web desde el repositorio con `npm ci` y `npm start`, y las variables de la sección 2.
3. Agrega un **disco persistente** montado en la carpeta `uploads` del proyecto. Sin disco persistente, las imágenes se borran al reiniciar.
4. Ejecuta `npm run db:init` y `npm run usuario:crear` desde la consola del servicio.
5. Configura `/api/salud` como verificación de salud.

## 5. Opción C: servidor propio (VPS con Ubuntu)

```bash
# Paquetes base
sudo apt update && sudo apt install -y nginx mysql-server git
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo npm install -g pm2

# Código y dependencias
git clone https://github.com/FrancoMx3/PortalUNP.git /opt/portalunp
cd /opt/portalunp && git checkout v1.0.0 && npm ci
cp .env.example .env   # completar con los valores de la sección 2

# Base de datos y usuario propio
sudo mysql < server/db/crear_usuario_app.sql   # editar antes la contraseña del archivo
npm run db:init
npm run usuario:crear -- --email director@unp.edu.pe --rol DIRECTOR --nombres "Nombre" --apellidos "Apellidos"

# Proceso permanente
pm2 start server/server.js --name portalunp && pm2 save && pm2 startup
```

Nginx como proxy con HTTPS (`TRUST_PROXY=1` en `.env`):

```nginx
server {
  server_name admision.ejemplo.pe;
  client_max_body_size 16m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Certificado gratuito: `sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d admision.ejemplo.pe`.

## 6. Respaldos (RNF-11)

- Base de datos: `mysqldump --single-transaction portal_unp > respaldo_$(date +%F).sql` una vez al día (cron o tarea programada de la plataforma). Conserva al menos 7 días.
- Carpeta `uploads/`: copia diaria junto con `ARCHIVOS_CLAVE` guardada aparte.

## 7. Comprobación después de publicar

| Prueba | Resultado esperado |
| --- | --- |
| `curl -I https://<dominio>/` | 200 con `Content-Security-Policy`, `X-Frame-Options: DENY`, `Strict-Transport-Security` |
| `curl https://<dominio>/api/salud` | `{"estado":"ok", ... "bd":{"estado":"ok"}}` |
| Registro de prueba completo (P01 a P03) | Correo institucional generado y panel con P03 Confirmado |
| Aprobar documentos con Dirección o Verificación | P04 Validado y ticket con aula y asiento |
| Escanear el QR del ticket con un celular | `/verificar.html` muestra «Ticket válido» |
| Revisar los logs de la plataforma | `SISTEMA_INICIO` y `BD_CONEXION` con estado `ok` |

Al terminar, actualiza la URL en el README, en el plan de monitoreo (S16) y en el registro de despliegue (S15).
