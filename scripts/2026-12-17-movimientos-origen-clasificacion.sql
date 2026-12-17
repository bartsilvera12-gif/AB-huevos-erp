-- Permitir origen 'clasificacion' / 'clasificacion_revertida' en movimientos_inventario.
-- Cada clasificación fallaba al registrar su movimiento de ENTRADA con
-- "violates check constraint movimientos_inventario_origen_check".
--
-- Seguro: la lista nueva = valores que usa el código ∪ todos los que ya existen
-- en la tabla, así ninguna fila actual queda fuera de la restricción.

\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  permitidos text[];
  lista text;
BEGIN
  SELECT array_agg(DISTINCT v ORDER BY v) INTO permitidos FROM (
    SELECT unnest(ARRAY[
      'compra', 'venta', 'venta_anulada', 'ajuste_manual', 'inventario_inicial',
      'produccion', 'nota_remision', 'clasificacion', 'clasificacion_revertida'
    ]) AS v
    UNION
    SELECT DISTINCT origen FROM abhuevos.movimientos_inventario WHERE origen IS NOT NULL
  ) s;

  SELECT string_agg(quote_literal(v), ', ') INTO lista FROM unnest(permitidos) v;

  ALTER TABLE abhuevos.movimientos_inventario
    DROP CONSTRAINT IF EXISTS movimientos_inventario_origen_check;
  EXECUTE format(
    'ALTER TABLE abhuevos.movimientos_inventario ADD CONSTRAINT movimientos_inventario_origen_check CHECK (origen = ANY (ARRAY[%s]::text[]))',
    lista
  );
  RAISE NOTICE 'Orígenes permitidos: %', lista;
END $$;

COMMIT;
