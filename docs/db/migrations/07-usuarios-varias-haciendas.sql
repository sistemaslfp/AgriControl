-- Usuarios web con varias haciendas (2026-10-08).
--
-- Un usuario que no es admin global puede tener 1..n haciendas o todas:
--   users.finca_id NULL y sin filas aqui = todas las haciendas (solo datos:
--                                          las maestras compartidas siguen
--                                          siendo del admin global).
--   filas en users_finca                  = esas haciendas. users.finca_id
--                                          guarda la primera por compatibilidad.
-- En la web, quien tiene mas de una alterna desde la barra superior entre
-- cada hacienda y "todas las mias" (acceso_helper.php).
-- Idempotente.

USE lfp_prodapp;

CREATE TABLE IF NOT EXISTS users_finca (
  user_id  INT(11) UNSIGNED NOT NULL,
  finca_id INT(11)          NOT NULL,
  PRIMARY KEY (user_id, finca_id),
  KEY idx_users_finca_finca (finca_id),
  CONSTRAINT fk_users_finca_user  FOREIGN KEY (user_id)  REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_users_finca_finca FOREIGN KEY (finca_id) REFERENCES z_finca (id)
) ENGINE=InnoDB;

-- Lo asignado hasta hoy pasa tal cual: una hacienda por usuario.
INSERT IGNORE INTO users_finca (user_id, finca_id)
SELECT id, finca_id FROM users WHERE finca_id IS NOT NULL;

UPDATE `groups` SET description = 'Tablas maestras de sus haciendas' WHERE id = 4;
