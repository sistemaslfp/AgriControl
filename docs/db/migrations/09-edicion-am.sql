-- Edicion de tareas AM desde la app (v0.1.60, 2026-10-14).
--
-- Un supervisor puede corregir una tarea AM abierta que cargo en su equipo,
-- aunque ya se haya enviado: lote, modulos, cultivo, subtarea, personal y un
-- comentario que se agrega al anterior. El guid del AM NO cambia: la edicion
-- viaja como registro propio (`am_edicion` en /v4/sync) que apunta al AM.
--
--   modificar  UPDATE de la fila con `cierre_guid IS NULL`.
--   anular     quitar a una persona de la tarea. Se cierra la fila con
--              cierre_guid = guid de la edicion y cierre_origen = 'anulada':
--              la persona queda libre para otra tarea sin cerrar en 0, y un
--              PM o una cosecha posteriores se rechazan con motivo legible.
--
-- Cambiar a una persona por otra = anular la suya + un AM nuevo para la otra.
--
-- Las vistas de pago, AM y PM excluyen las filas anuladas: una persona quitada
-- de la tarea no trabajo en ella. Idempotente.

USE lfp_prodapp;

-- Bitacora de ediciones. El guid UNIQUE es lo que hace idempotente el reenvio
-- (ACK perdido): sin el, el comentario se agregaria dos veces. `antes` y
-- `despues` guardan los campos tocados, para saber quien cambio que.
CREATE TABLE IF NOT EXISTS lfp_am_edicion (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  guid                CHAR(36)     NOT NULL,
  lfp_am_id           INT          NOT NULL,
  accion              VARCHAR(10)  NOT NULL,
  antes               LONGTEXT     NULL,
  despues             LONGTEXT     NULL,
  comentario          VARCHAR(255) NULL,
  device_alias        VARCHAR(50)  NULL,
  created_at_device   DATETIME     NULL,
  received_at_server  DATETIME     NOT NULL,
  device_clock_offset INT          NULL,
  UNIQUE KEY uq_am_edicion_guid (guid),
  KEY idx_am_edicion_am (lfp_am_id),
  CONSTRAINT fk_am_edicion_am FOREIGN KEY (lfp_am_id) REFERENCES lfp_am(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- ---------------------------------------------------------------------------
-- Vistas: mismas definiciones vigentes (04, 05 y 08) mas el filtro de
-- anuladas. Nada mas cambia.
-- ---------------------------------------------------------------------------

-- 04: pago
CREATE OR REPLACE VIEW vw_lfp_reporte_pago AS
SELECT am.fecha_proceso                                          AS fecha,
       CAST(LEFT(YEARWEEK(am.fecha_proceso, 3), 4) AS UNSIGNED)  AS anio,
       WEEK(am.fecha_proceso, 3)                                 AS semana,
       f.nombre                                                  AS finca,
       tra.nombre                                                AS nombre,
       tra.cedula                                                AS cedula,
       res.nombre                                                AS nombre1,
       sub.nombre_subtarea                                       AS nombre_subtarea,
       lot.lote                                                  AS lote,
       (SELECT GROUP_CONCAT(zm.modulo ORDER BY zm.modulo)
          FROM z_modulo zm WHERE FIND_IN_SET(zm.id, am.modulos)) AS modulo,
       am.cantidad                                               AS cantidad,
       sub.tarifa                                                AS tarifa,
       am.cantidad * sub.tarifa                                  AS total
  FROM lfp_am am
  JOIN z_personal tra ON tra.id = am.personal_id
  -- Quien cerró manda sobre quien programó: si el avance lo cargó otro
  -- responsable, el pago lo firma él. COALESCE porque las filas abiertas no
  -- tienen responsable de cierre (y quedan fuera igual por el WHERE).
  JOIN z_personal res ON res.id = COALESCE(am.responsable_cierre_id, am.responsable_id)
  JOIN z_subtarea sub ON sub.id = am.subtarea_id
  JOIN z_finca    f   ON f.id   = am.finca_id
  JOIN z_lote     lot ON lot.id = am.lote_id
 -- Sólo lo cerrado: una programación sin avance no se paga.
 WHERE am.cierre_guid IS NOT NULL
   AND COALESCE(am.cierre_origen, '') <> 'anulada';

-- 04: programacion AM (web AM.php)
CREATE OR REPLACE VIEW vw_lfp_reporte_am_base AS
SELECT DATE(am.fecha_proceso)                 AS fecha,
       TIME_FORMAT(am.fecha_proceso, '%H:%i') AS hora,
       am.finca_id                            AS id_finca,
       UCASE(fin.nombre)                      AS finca,
       UCASE(res.nombre)                      AS supervisor,
       UCASE(cul.nombre)                      AS cultivo,
       lot.lote                               AS lote,
       am.modulos                             AS modulos,
       UCASE(tra.nombre)                      AS operario,
       UCASE(sub.nombre_subtarea)             AS subtarea
  FROM lfp_am am
  JOIN z_personal tra ON tra.id = am.personal_id
  -- El de la MAÑANA, no el del cierre: esta vista es la programación.
  JOIN z_personal res ON res.id = am.responsable_id
  JOIN z_finca    fin ON fin.id = am.finca_id
  JOIN z_cultivo  cul ON cul.id = am.cultivo_id
  JOIN z_lote     lot ON lot.id = am.lote_id
  JOIN z_subtarea sub ON sub.id = am.subtarea_id
 WHERE COALESCE(am.cierre_origen, '') <> 'anulada';

-- 04: reporte AM por semana (Reporteam_model.php)
CREATE OR REPLACE VIEW vw_lfp_reporte_am AS
SELECT CAST(LEFT(YEARWEEK(am.fecha_proceso, 3), 4) AS UNSIGNED) AS anno,
       WEEK(am.fecha_proceso, 3)                                AS semana,
       DATE(am.fecha_proceso)                                   AS fecha,
       TIME_FORMAT(am.fecha_proceso, '%H:%i')                   AS hora,
       UCASE(fin.nombre)                                        AS finca,
       UCASE(res.nombre)                                        AS supervisor,
       UCASE(cul.nombre)                                        AS cultivo,
       lot.lote                                                 AS lote,
       UCASE(tra.nombre)                                        AS operario,
       UCASE(sub.nombre_subtarea)                               AS subtarea
  FROM lfp_am am
  JOIN z_personal tra ON tra.id = am.personal_id
  JOIN z_personal res ON res.id = am.responsable_id
  JOIN z_finca    fin ON fin.id = am.finca_id
  JOIN z_cultivo  cul ON cul.id = am.cultivo_id
  JOIN z_lote     lot ON lot.id = am.lote_id
  JOIN z_subtarea sub ON sub.id = am.subtarea_id
 WHERE COALESCE(am.cierre_origen, '') <> 'anulada';

-- 08: reporte PM con cosecha por modulo
CREATE OR REPLACE VIEW vw_lfp_reporte_pm AS
SELECT tra.nombre                            AS nombre_trabajador,
       am.finca_id                           AS id_finca,
       fin.nombre                            AS nombre_finca,
       tra.cedula                            AS cedula,
       est.descripcion_estado                AS descripcion_estado,
       COALESCE(rci.nombre, res.nombre)      AS nombre_supervisor,
       tar.nombre                            AS grupo_labor,
       sub.codigo_subtarea                   AS codigo_labor,
       sub.nombre_subtarea                   AS nombre_labor,
       am.lote_id                            AS lote,
       CASE WHEN r.lfp_am_id IS NULL THEN am.modulos
            ELSE CAST(r.modulo_id AS CHAR) END  AS modulo,
       COALESCE(r.cantidad, am.cantidad)     AS cantidad,
       ula.ulabor_nombre                     AS unidad_labor,
       sub.tarifa                            AS tarifa,
       FORMAT(COALESCE(r.cantidad, am.cantidad) * sub.tarifa, 3) AS total,
       cul.nombre                            AS cultivo,
       am.comentario_cierre                  AS comentario,
       DATE(am.fecha_proceso)                AS fecha
  FROM lfp_am am
  JOIN z_personal        tra ON tra.id = am.personal_id
  JOIN z_personal        res ON res.id = am.responsable_id
  LEFT JOIN z_personal   rci ON rci.id = am.responsable_cierre_id
  JOIN z_subtarea        sub ON sub.id = am.subtarea_id
  JOIN z_personal_estado est ON est.id = tra.estado
  JOIN z_cultivo         cul ON cul.id = am.cultivo_id
  JOIN z_ulabor          ula ON ula.id = sub.unidad_labor_id
  LEFT JOIN z_tarea      tar ON tar.id = sub.tarea_id
  JOIN z_finca           fin ON fin.id = am.finca_id
  LEFT JOIN vw_lfp_cosecha_reparto r ON r.lfp_am_id = am.id
 WHERE am.cierre_guid IS NOT NULL
   AND COALESCE(am.cierre_origen, '') <> 'anulada';

-- 05: ajustes de pago (Payment_model.php)
CREATE OR REPLACE VIEW vw_lfp_ajuste_pago AS
SELECT am.id                                                     AS id,
       am.finca_id                                               AS farm_id,
       fin.nombre                                                AS farm_name,
       CAST(LEFT(YEARWEEK(am.fecha_proceso, 3), 4) AS UNSIGNED)  AS pm_year,
       WEEK(am.fecha_proceso, 3)                                 AS pm_week,
       DATE(am.fecha_proceso)                                    AS pm_date,
       res.id                                                    AS supervisor_id,
       res.nombre                                                AS supervisor_name,
       tra.id                                                    AS operator_id,
       tra.nombre                                                AS operator_name,
       tra.estado                                                AS operator_status,
       tra.cedula                                                AS operator_docid,
       am.subtarea_id                                            AS subtask_id,
       sub.codigo_subtarea                                       AS subtask_code,
       sub.nombre_subtarea                                       AS subtask_name,
       cg.cost_group_name                                        AS cost_group_name,
       lot.lote                                                  AS lot,
       (SELECT GROUP_CONCAT(zm.modulo SEPARATOR ', ')
          FROM z_modulo zm WHERE FIND_IN_SET(zm.id, am.modulos)) AS modules,
       am.cantidad                                               AS pm_quantity,
       sub.tarifa                                                AS pm_rate,
       am.cantidad * sub.tarifa                                  AS pm_total,
       COALESCE(adj.bonus_discount, 0)                           AS bonus_discount,
       adj.observations                                          AS observations,
       COALESCE(ded.deduction, 0)                                AS deduction,
       ded.observation                                           AS observation,
       am.fecha_proceso                                          AS pm_fecha_proceso
  FROM lfp_am am
  LEFT JOIN tbl_pm_payment_daily_adjustment adj ON adj.pm_id = am.id
  LEFT JOIN tbl_pm_payment_weekly_deductions ded
         ON ded.operator_id = am.personal_id
        AND ded.pm_year     = CAST(LEFT(YEARWEEK(am.fecha_proceso, 3), 4) AS UNSIGNED)
        AND ded.pm_week     = WEEK(am.fecha_proceso, 3)
        AND ded.farm_id     = am.finca_id
  JOIN z_personal         res ON res.id = COALESCE(am.responsable_cierre_id, am.responsable_id)
  JOIN z_personal         tra ON tra.id = am.personal_id
  JOIN z_subtarea         sub ON sub.id = am.subtarea_id
  JOIN tbl_pm_cost_groups cg  ON cg.id  = sub.cost_group_id
  JOIN z_finca            fin ON fin.id = am.finca_id
  JOIN z_lote             lot ON lot.id = am.lote_id
 WHERE am.cierre_guid IS NOT NULL
   AND COALESCE(am.cierre_origen, '') <> 'anulada';
