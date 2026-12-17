-- Conteo físico Casa Central — 17/12/2026
--   Tipo A 301 · Super 281 · Tipo C 28 · Tipo B 270 · Sucio 84 · Picado 139  (total 1.103)
--
-- 1) Respaldo completo del stock ANTES del ajuste (para auditar / revertir).
-- 2) Casa Central = conteo, para los 6 productos ligados a esos tipos de huevo.
-- 3) Stock total de esos 6 = suma de todos sus depósitos (Central + Abasto Norte).
-- Si no se encuentran exactamente 6 productos, aborta sin tocar nada.

\set ON_ERROR_STOP on
BEGIN;

-- 1) Respaldo -------------------------------------------------------------
CREATE TABLE abhuevos._respaldo_stock_20261217_productos AS
  SELECT id, empresa_id, nombre, sku, stock_actual, now() AS respaldado_at
  FROM abhuevos.productos;

CREATE TABLE abhuevos._respaldo_stock_20261217_ubicacion AS
  SELECT *, now() AS respaldado_at
  FROM abhuevos.productos_stock_ubicacion;

-- 2) Conteo → Casa Central ------------------------------------------------
CREATE TEMP TABLE conteo (tipo text, cantidad numeric) ON COMMIT DROP;
INSERT INTO conteo VALUES
  ('tipo a', 301), ('super', 281), ('tipo c', 28),
  ('tipo b', 270), ('sucio', 84),  ('picado', 139);

CREATE TEMP TABLE ajuste ON COMMIT DROP AS
  SELECT t.producto_id, p.nombre AS producto, c.tipo, c.cantidad,
         u.id AS central_id, u.empresa_id
  FROM conteo c
  JOIN abhuevos.granja_tipos_huevo t ON lower(trim(t.nombre)) = c.tipo AND t.producto_id IS NOT NULL
  JOIN abhuevos.productos p ON p.id = t.producto_id
  JOIN abhuevos.inventario_ubicaciones u ON u.codigo = 'CENTRAL' AND u.empresa_id = p.empresa_id;

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM ajuste;
  IF n <> 6 THEN
    RAISE EXCEPTION 'Se esperaban 6 productos y se encontraron %. No se aplicó nada. Revisar nombres en granja_tipos_huevo.', n;
  END IF;
END $$;

-- Vista previa: cómo estaba → cómo queda
SELECT a.tipo, a.producto,
       p.stock_actual                        AS total_antes,
       coalesce(s.stock, 0)                  AS central_antes,
       a.cantidad                            AS central_nuevo
FROM ajuste a
JOIN abhuevos.productos p ON p.id = a.producto_id
LEFT JOIN abhuevos.productos_stock_ubicacion s
  ON s.producto_id = a.producto_id AND s.ubicacion_id = a.central_id
ORDER BY a.tipo;

UPDATE abhuevos.productos_stock_ubicacion s
   SET stock = a.cantidad, updated_at = now()
  FROM ajuste a
 WHERE s.producto_id = a.producto_id AND s.ubicacion_id = a.central_id;

INSERT INTO abhuevos.productos_stock_ubicacion (empresa_id, ubicacion_id, producto_id, stock)
SELECT a.empresa_id, a.central_id, a.producto_id, a.cantidad
  FROM ajuste a
 WHERE NOT EXISTS (
   SELECT 1 FROM abhuevos.productos_stock_ubicacion s
    WHERE s.producto_id = a.producto_id AND s.ubicacion_id = a.central_id);

-- 3) Stock total = suma de depósitos ---------------------------------------
UPDATE abhuevos.productos p
   SET stock_actual = sub.suma, updated_at = now()
  FROM (SELECT s.producto_id, sum(s.stock) AS suma
          FROM abhuevos.productos_stock_ubicacion s
          JOIN ajuste a ON a.producto_id = s.producto_id
         GROUP BY s.producto_id) sub
 WHERE p.id = sub.producto_id;

-- Resultado final
SELECT a.tipo, a.producto, p.stock_actual AS total_nuevo,
       (SELECT stock FROM abhuevos.productos_stock_ubicacion
         WHERE producto_id = a.producto_id AND ubicacion_id = a.central_id) AS central_nuevo
FROM ajuste a
JOIN abhuevos.productos p ON p.id = a.producto_id
ORDER BY a.tipo;

COMMIT;
