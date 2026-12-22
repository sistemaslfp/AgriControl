-- Reportes de cosecha segmentados por modulo (2026-10-13).
--
-- Desde 2026-09-28 cada saco lleva su modulo (lfp_cosecha_saco.modulo_id).
-- lfp_am.modulos es la LISTA de la tarea ("1,2") y no reparte libras, asi que
-- ningun reporte fuera del AM deberia mostrarla (Kevin, 2026-10-13). Aqui:
--
--   vw_lfp_cosecha_reparto   base comun: una fila por cosecha x modulo de saco.
--   vw_lfp_reporte_pm        Reporte de pago: la cosecha sale una fila por modulo.
--   vw_lfp_cosecha_modulo    Reporte de cosecha: una fila por persona x modulo.
--   vw_lfp_cosecha_resumen   Resumen jornales: Fecha-Lote-Modulo.
--
-- Los PM que NO son cosecha y tienen varios modulos siguen como estaban: no hay
-- dato de cuanto se trabajo en cada uno y el criterio de reparto esta pendiente.
--
-- Sacos sin modulo: NULL si el lote no trabaja por modulos (correcto) y
-- 'Sin asignar' si el lote si tiene modulos (dato incompleto, a la vista).
--
-- vw_lfp_cosecha NO cambia de grano (una fila por cierre): la usan
-- vw_lfp_cosecha_saco y quien necesite el cierre entero.
-- Idempotente (CREATE OR REPLACE).

USE lfp_prodapp;

-- ---------------------------------------------------------------------------
-- Reparto de una cosecha por modulo de saco.
--
-- `libras` y `sacos` son los del modulo. `cantidad` es la parte de
-- lfp_am.cantidad que le toca, en proporcion a las libras: hoy cantidad =
-- total_peso y la parte ES las libras, pero 515 cosechas migradas tienen un
-- ajuste y el pago sigue al AM, no a la bascula. Se redondea a 2 decimales y
-- el modulo con mas libras absorbe la diferencia de redondeo: la suma de las
-- partes da EXACTO am.cantidad, que es lo que se paga.
-- Una cosecha sin sacos (sync_cosecha no lo permite) sale con una fila de
-- modulo NULL y toda la cantidad, para que el pago no desaparezca.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_lfp_cosecha_reparto AS
SELECT x.cosecha_id,
       x.lfp_am_id,
       x.modulo_id,
       x.libras,
       x.sacos,
       x.cantidad_base
         + CASE WHEN x.rn = 1
                THEN x.am_cantidad - SUM(x.cantidad_base) OVER (PARTITION BY x.cosecha_id)
                ELSE 0 END                                         AS cantidad
  FROM (SELECT c.id                                                AS cosecha_id,
               c.lfp_am_id                                         AS lfp_am_id,
               s.modulo_id                                         AS modulo_id,
               COALESCE(SUM(s.libras), 0)                          AS libras,
               COUNT(s.id)                                         AS sacos,
               am.cantidad                                         AS am_cantidad,
               COALESCE(ROUND(am.cantidad * SUM(s.libras)
                     / NULLIF(SUM(SUM(s.libras)) OVER (PARTITION BY c.id), 0), 2), 0)
                                                                   AS cantidad_base,
               ROW_NUMBER() OVER (PARTITION BY c.id
                                  ORDER BY SUM(s.libras) DESC, s.modulo_id) AS rn
          FROM lfp_cosecha c
          JOIN lfp_am      am ON am.id = c.lfp_am_id
          LEFT JOIN lfp_cosecha_saco s ON s.cosecha_id = c.id
         GROUP BY c.id, c.lfp_am_id, s.modulo_id, am.cantidad) x;

-- ---------------------------------------------------------------------------
-- Reporte de pago (PM.php reportePagos). Mismas columnas y orden que en 04.
-- Lo unico nuevo: una cosecha sale en una fila por modulo de saco, con su
-- `cantidad` y su `total`. Lo demas (PM sin cosecha) queda igual.
-- `modulo` sigue siendo id (la pantalla lo traduce con su multiselect).
-- `total` sigue siendo FORMAT(...,3) por contrato con la pantalla; la suma
-- de los totales por modulo puede diferir en 0,001 del total entero. El
-- numero de nomina sigue saliendo de vw_lfp_reporte_pago.
-- ---------------------------------------------------------------------------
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
 WHERE am.cierre_guid IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Reporte de cosecha (Cosechacacao.php index): una fila por persona x modulo.
-- Mismas columnas que vw_lfp_cosecha mas `cosecha_id` y `modulo_id`.
-- `id` es texto 'cosecha-modulo' (0 = sin modulo): unico, sirve de PK a
-- Grocery CRUD. `total_peso`, `total_sacos`, `cantidad` y `total` son los
-- del modulo.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_lfp_cosecha_modulo AS
SELECT CONCAT(v.id, '-', COALESCE(r.modulo_id, 0))              AS id,
       v.id                                                      AS cosecha_id,
       v.guid, v.lfp_am_id, v.am_guid, v.fecha, v.anio, v.semana,
       v.finca_id, v.finca, v.cultivo_id, v.cultivo, v.lote_id, v.lote,
       r.modulo_id                                               AS modulo_id,
       CASE WHEN r.modulo_id IS NOT NULL THEN m.modulo
            WHEN am.modulos IS NULL OR am.modulos = '' THEN NULL
            ELSE 'Sin asignar' END                               AS modulo,
       v.tarea_id, v.tarea, v.subtarea_id, v.nombre_subtarea,
       v.unidad_labor_id, v.unidad_labor, v.trabajador_id, v.nombre, v.cedula,
       v.responsable_id, v.nombre1,
       r.sacos                                                   AS total_sacos,
       r.libras                                                  AS total_peso,
       ROUND(r.libras / NULLIF(r.sacos, 0), 2)                   AS peso_promedio_saco,
       r.cantidad                                                AS cantidad,
       v.tarifa,
       r.cantidad * v.tarifa                                     AS total,
       v.hora_cierre, v.observaciones, v.origen, v.dispositivo,
       v.creado_en_dispositivo, v.recibido_en_servidor
  FROM vw_lfp_cosecha v
  JOIN vw_lfp_cosecha_reparto r ON r.cosecha_id = v.id
  JOIN lfp_am   am ON am.id = v.lfp_am_id
  LEFT JOIN z_modulo m ON m.id = r.modulo_id;

-- ---------------------------------------------------------------------------
-- Resumen jornales (Cosechacacao.php resumen). Grano Fecha-Finca-Lote-Modulo.
--
-- En este proyecto jornal = persona (Kevin, 2026-10-13): `jornales` es
-- cuantas personas distintas cosecharon en ese lote-modulo ese dia. Una
-- persona con sacos en dos modulos cuenta en los dos. `total_peso` y
-- `total_sacos` son la suma de las n personas en ese modulo.
--
-- Supervisor, tarea y subtarea ya no parten la linea: van como texto con
-- todos los que aparecen (antes eran ids traducidos por la pantalla).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_lfp_cosecha_resumen AS
SELECT ROW_NUMBER() OVER (ORDER BY DATE(am.fecha_proceso), am.finca_id,
                                   am.lote_id, r.modulo_id)        AS id,
       DATE(am.fecha_proceso)                                      AS fecha,
       GROUP_CONCAT(DISTINCT res.nombre ORDER BY res.nombre SEPARATOR ', ') AS supervisor,
       am.finca_id                                                 AS finca,
       am.lote_id                                                  AS lote,
       r.modulo_id                                                 AS modulo_id,
       CASE WHEN r.modulo_id IS NOT NULL THEN MAX(m.modulo)
            WHEN MAX(COALESCE(am.modulos, '')) = '' THEN NULL
            ELSE 'Sin asignar' END                                 AS modulos,
       GROUP_CONCAT(DISTINCT tar.nombre ORDER BY tar.nombre SEPARATOR ', ') AS tarea,
       GROUP_CONCAT(DISTINCT sub.nombre_subtarea ORDER BY sub.nombre_subtarea SEPARATOR ', ') AS subtarea,
       SUM(r.libras)                                               AS total_peso,
       SUM(r.sacos)                                                AS total_sacos,
       COUNT(DISTINCT am.personal_id)                              AS jornales
  FROM vw_lfp_cosecha_reparto r
  JOIN lfp_am     am  ON am.id  = r.lfp_am_id
  JOIN z_subtarea sub ON sub.id = am.subtarea_id
  JOIN z_personal res ON res.id = COALESCE(am.responsable_cierre_id, am.responsable_id)
  LEFT JOIN z_tarea  tar ON tar.id = sub.tarea_id
  LEFT JOIN z_modulo m   ON m.id   = r.modulo_id
 GROUP BY DATE(am.fecha_proceso), am.finca_id, am.lote_id, r.modulo_id;
