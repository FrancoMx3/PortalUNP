-- Crea un usuario de MySQL con permisos solo sobre la base del portal.
-- Ejecútalo una vez con un usuario administrador (por ejemplo desde MySQL Workbench)
-- y luego pon DB_USER=portalunp_app y su contraseña en el archivo .env.
-- Cambia la contraseña antes de ejecutarlo.

CREATE USER IF NOT EXISTS 'portalunp_app'@'localhost' IDENTIFIED BY 'CambiaEstaClave#2027';
GRANT SELECT, INSERT, UPDATE, DELETE ON portal_unp.* TO 'portalunp_app'@'localhost';
FLUSH PRIVILEGES;

-- Para crear o reiniciar las tablas (npm run db:init / db:reset) se necesita además:
-- GRANT CREATE, DROP, ALTER, INDEX, REFERENCES ON portal_unp.* TO 'portalunp_app'@'localhost';
