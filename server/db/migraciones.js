const fs = require('fs');
const path = require('path');

// Migraciones idempotentes del esquema existente. El servidor las aplica al arrancar para que
// cargar el paquete en Elastic Beanstalk no dependa de ejecutar SQL a mano en RDS.
const MIGRACIONES = [
  {
    nombre: 'tabla_bajas_documentales',
    async necesaria(db) {
      const [filas] = await db.query("SHOW TABLES LIKE 'bajas_documentales'");
      return filas.length === 0;
    },
    async aplicar(db) {
      await db.query(fs.readFileSync(path.join(__dirname, 'bajas_documentales.sql'), 'utf8'));
    }
  },
  {
    nombre: 'estado_devuelto_en_pagos',
    async necesaria(db) {
      const [[columna]] = await db.query("SHOW COLUMNS FROM pagos LIKE 'estado'");
      return !String(columna.Type).includes("'Devuelto'");
    },
    async aplicar(db) {
      await db.query("ALTER TABLE pagos MODIFY estado ENUM('Pendiente','Validado','Devuelto') NOT NULL DEFAULT 'Pendiente'");
    }
  },
  {
    nombre: 'devolucion_de_bajas_anteriores',
    async necesaria(db) {
      const [[{ n }]] = await db.query(
        "SELECT COUNT(*) AS n FROM pagos pg JOIN bajas_documentales b ON b.postulante_id = pg.postulante_id WHERE pg.estado = 'Validado'"
      );
      return Number(n) > 0;
    },
    async aplicar(db) {
      await db.query(
        "UPDATE pagos pg JOIN bajas_documentales b ON b.postulante_id = pg.postulante_id SET pg.estado = 'Devuelto' WHERE pg.estado = 'Validado'"
      );
    }
  }
];

async function aplicarMigraciones(db, avisar = () => {}) {
  const aplicadas = [];
  for (const migracion of MIGRACIONES) {
    if (await migracion.necesaria(db)) {
      await migracion.aplicar(db);
      aplicadas.push(migracion.nombre);
      avisar(migracion.nombre);
    }
  }
  return aplicadas;
}

module.exports = { aplicarMigraciones, MIGRACIONES };
