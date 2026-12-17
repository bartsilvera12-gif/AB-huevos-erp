-- Revierte el ajuste del conteo de Casa Central del 17/12/2026.
-- Restaura stock total y stock por depósito desde los respaldos
-- creados por 2026-12-17-conteo-casa-central.sql.
-- OJO: también deshace cualquier movimiento de stock posterior al respaldo
-- para los productos afectados. Usar solo si el ajuste salió mal.

\set ON_ERROR_STOP on
BEGIN;

UPDATE abhuevos.productos p
   SET stock_actual = r.stock_actual, updated_at = now()
  FROM abhuevos._respaldo_stock_20261217_productos r
 WHERE p.id = r.id AND p.stock_actual IS DISTINCT FROM r.stock_actual;

UPDATE abhuevos.productos_stock_ubicacion s
   SET stock = r.stock, updated_at = now()
  FROM abhuevos._respaldo_stock_20261217_ubicacion r
 WHERE s.id = r.id AND s.stock IS DISTINCT FROM r.stock;

-- Filas de depósito creadas por el ajuste (no existían en el respaldo)
DELETE FROM abhuevos.productos_stock_ubicacion s
 WHERE NOT EXISTS (SELECT 1 FROM abhuevos._respaldo_stock_20261217_ubicacion r WHERE r.id = s.id)
   AND s.updated_at >= (SELECT min(respaldado_at) FROM abhuevos._respaldo_stock_20261217_ubicacion);

COMMIT;
