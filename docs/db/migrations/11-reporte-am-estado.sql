-- 11-reporte-am-estado.sql
-- Reporte de labores (AM.php): columna `estado_trabajador` al lado del
-- trabajador (Afiliado, Periodo de prueba, etc., de z_personal_estado).
-- Es el estado ACTUAL de la persona en z_personal, no el que tenia el dia de
-- la tarea: no hay historial de estados.
-- LEFT JOIN para no perder filas de personal sin estado. Idempotente.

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
       UCASE(sub.nombre_subtarea)             AS subtarea
  FROM lfp_am am
  JOIN z_personal tra ON tra.id = am.personal_id
  JOIN z_personal res ON res.id = am.responsable_id
  LEFT JOIN z_personal_estado est ON est.id = tra.estado
  JOIN z_finca    fin ON fin.id = am.finca_id
  JOIN z_cultivo  cul ON cul.id = am.cultivo_id
  JOIN z_lote     lot ON lot.id = am.lote_id
  JOIN z_subtarea sub ON sub.id = am.subtarea_id
 WHERE COALESCE(am.cierre_origen, '') <> 'anulada';
