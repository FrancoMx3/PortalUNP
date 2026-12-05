-- Devolución del pago de inscripción al dar de baja un expediente documental.
-- Requiere bajas_documentales. Admite ejecuciones repetidas y conserva los pagos existentes.
ALTER TABLE pagos MODIFY estado ENUM('Pendiente','Validado','Devuelto') NOT NULL DEFAULT 'Pendiente';

-- Las bajas registradas antes de esta versión también devuelven su pago.
UPDATE pagos pg
  JOIN bajas_documentales b ON b.postulante_id = pg.postulante_id
   SET pg.estado = 'Devuelto'
 WHERE pg.estado = 'Validado';
