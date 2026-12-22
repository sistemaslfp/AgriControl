-- 10-cosecha-sin-sacos.sql
-- Una cosecha sin filas en lfp_cosecha_saco (cierre corregido a mano, p. ej.
-- un PM cerrado como platano y pasado a cacao) salia con total_peso 0 en el
-- reporte y en el resumen: vw_lfp_cosecha_reparto sumaba libras de sacos.
-- Ahora, si la cosecha no tiene sacos, `libras` toma lfp_cosecha.total_peso.
-- `sacos` sigue en 0: no se inventan sacos que nadie peso.
-- `cantidad` (lo que se paga) no cambia.
-- Idempotente (CREATE OR REPLACE).

USE lfp_prodapp;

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
               CASE WHEN COUNT(s.id) = 0 THEN c.total_peso
                    ELSE SUM(s.libras) END                         AS libras,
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
         GROUP BY c.id, c.lfp_am_id, s.modulo_id, am.cantidad, c.total_peso) x;
