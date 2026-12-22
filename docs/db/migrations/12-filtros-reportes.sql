-- 12-filtros-reportes.sql
-- Filtros de los listados (helpers/filtros_helper.php) por Supervisor, Lote,
-- Modulo, Estado y Subtarea. Las dos vistas traian solo nombres, y "Lote 1"
-- existe en las dos haciendas: aqui se agregan los id, al final, para filtrar
-- sin confundirlos. Las columnas que ya existian no cambian.
-- Correr ANTES de subir el codigo de los filtros. Idempotente.

USE lfp_prodapp;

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
       est.descripcion_estado                 AS estado_trabajador,
       UCASE(sub.nombre_subtarea)             AS subtarea,
       am.responsable_id                      AS supervisor_id,
       am.lote_id                             AS lote_id,
       am.subtarea_id                         AS subtarea_id,
       tra.estado                             AS estado_id
  FROM lfp_am am
  JOIN z_personal tra ON tra.id = am.personal_id
  JOIN z_personal res ON res.id = am.responsable_id
  LEFT JOIN z_personal_estado est ON est.id = tra.estado
  JOIN z_finca    fin ON fin.id = am.finca_id
  JOIN z_cultivo  cul ON cul.id = am.cultivo_id
  JOIN z_lote     lot ON lot.id = am.lote_id
  JOIN z_subtarea sub ON sub.id = am.subtarea_id
 WHERE COALESCE(am.cierre_origen, '') <> 'anulada';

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
       DATE(am.fecha_proceso)                AS fecha,
       COALESCE(am.responsable_cierre_id, am.responsable_id) AS supervisor_id,
       am.subtarea_id                        AS subtarea_id,
       tra.estado                            AS estado_id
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
