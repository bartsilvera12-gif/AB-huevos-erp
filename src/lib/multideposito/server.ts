/**
 * Helpers server-side para el modelo multi-depósito.
 * Se usan desde APIs (rutas de clasificación, ventas, anulaciones, etc.).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Resuelve el ID de la ubicación por código (CENTRAL, ABASTO-N, …).
 * Cachea en memoria por (empresa_id, codigo) durante la vida del proceso.
 */
const cache = new Map<string, string>();

export async function getUbicacionIdByCodigo(
  supabase: SupabaseClient,
  empresaId: string,
  codigo: string
): Promise<string | null> {
  const key = `${empresaId}::${codigo}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const q = await supabase
    .from("inventario_ubicaciones")
    .select("id")
    .eq("empresa_id", empresaId)
    .eq("codigo", codigo)
    .eq("activo", true)
    .maybeSingle();
  if (q.error || !q.data) return null;
  const id = (q.data as { id: string }).id;
  cache.set(key, id);
  return id;
}

/**
 * Ajusta el stock por ubicación (INSERT o UPDATE del registro (empresa, producto, ubicacion)).
 * `delta` positivo suma, negativo resta. No permite quedar en negativo — devuelve string con error.
 */
export async function ajustarStockUbicacion(
  supabase: SupabaseClient,
  empresaId: string,
  ubicacionId: string,
  productoId: string,
  delta: number
): Promise<string | null> {
  const q = await supabase
    .from("productos_stock_ubicacion")
    .select("id, stock")
    .eq("empresa_id", empresaId)
    .eq("ubicacion_id", ubicacionId)
    .eq("producto_id", productoId)
    .maybeSingle();
  if (q.error) return q.error.message;
  if (q.data) {
    const nuevo = Number((q.data as { stock: number }).stock) + delta;
    if (nuevo < 0) return `Stock final negativo (${nuevo}) para producto ${productoId} en ubicación ${ubicacionId}`;
    const up = await supabase
      .from("productos_stock_ubicacion")
      .update({ stock: nuevo, updated_at: new Date().toISOString() })
      .eq("id", (q.data as { id: string }).id);
    return up.error ? up.error.message : null;
  } else {
    if (delta < 0) return `Sin fila de stock y delta negativo para producto ${productoId} en ubicación ${ubicacionId}`;
    const ins = await supabase
      .from("productos_stock_ubicacion")
      .insert({ empresa_id: empresaId, ubicacion_id: ubicacionId, producto_id: productoId, stock: delta });
    return ins.error ? ins.error.message : null;
  }
}

/**
 * Igual que `ajustarStockUbicacion`, pero con tope en 0: si el delta es negativo
 * y la ubicación tiene menos stock, descuenta solo lo disponible (mismo criterio
 * que usan las ventas). Devuelve cuánto se aplicó realmente (para registrar
 * `cantidad_descontada` en el movimiento) o el error.
 */
export async function ajustarStockUbicacionConTope(
  supabase: SupabaseClient,
  empresaId: string,
  ubicacionId: string,
  productoId: string,
  delta: number
): Promise<{ aplicado: number; error: string | null }> {
  if (delta === 0) return { aplicado: 0, error: null };
  let aplicado = delta;
  if (delta < 0) {
    const q = await supabase
      .from("productos_stock_ubicacion")
      .select("stock")
      .eq("empresa_id", empresaId)
      .eq("ubicacion_id", ubicacionId)
      .eq("producto_id", productoId)
      .maybeSingle();
    if (q.error) return { aplicado: 0, error: q.error.message };
    const disponible = Math.max(0, Number((q.data as { stock?: number } | null)?.stock ?? 0));
    aplicado = -Math.min(-delta, disponible);
    if (aplicado === 0) return { aplicado: 0, error: null };
  }
  const err = await ajustarStockUbicacion(supabase, empresaId, ubicacionId, productoId, aplicado);
  return { aplicado: err ? 0 : aplicado, error: err };
}
