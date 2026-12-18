"use client";

import { useEffect, useMemo, useState } from "react";
import { Egg, PiggyBank } from "lucide-react";
import { fetchDepositos, fetchStockDeposito } from "@/lib/multideposito/client";

type TipoHuevo = { id: string; codigo: number; nombre: string; producto_id?: string | null };
type ClasifLite = { detalle: Array<{ tipo_huevo_id: string; cantidad: number }> };

const HUEVOS_POR_PLANCHA = 30;

const fmt = (n: number) => n.toLocaleString("es-PY");

type Paleta = { grad: string; text: string; bar: string; border: string };
const PALETAS: Record<string, Paleta> = {
  amber:   { grad: "from-amber-100 to-amber-50",     text: "text-amber-800",   bar: "bg-amber-500",   border: "border-amber-200" },
  sky:     { grad: "from-sky-100 to-sky-50",         text: "text-sky-800",     bar: "bg-sky-500",     border: "border-sky-200" },
  emerald: { grad: "from-emerald-100 to-emerald-50", text: "text-emerald-800", bar: "bg-emerald-500", border: "border-emerald-200" },
  indigo:  { grad: "from-indigo-100 to-indigo-50",   text: "text-indigo-800",  bar: "bg-indigo-500",  border: "border-indigo-200" },
  purple:  { grad: "from-purple-100 to-purple-50",   text: "text-purple-800",  bar: "bg-purple-500",  border: "border-purple-200" },
  orange:  { grad: "from-orange-100 to-orange-50",   text: "text-orange-800",  bar: "bg-orange-500",  border: "border-orange-200" },
  rose:    { grad: "from-rose-100 to-rose-50",       text: "text-rose-800",    bar: "bg-rose-500",    border: "border-rose-200" },
  teal:    { grad: "from-teal-100 to-teal-50",       text: "text-teal-800",    bar: "bg-teal-500",    border: "border-teal-200" },
};
const POR_NOMBRE: Record<string, keyof typeof PALETAS> = {
  jumbo: "amber", super: "sky", "tipo a": "emerald", "tipo b": "indigo",
  "tipo c": "purple", picado: "orange", roto: "rose", sucio: "teal",
};
const ORDEN_PALETAS = Object.keys(PALETAS);

function paletaDe(nombre: string, idx: number): Paleta {
  const k = POR_NOMBRE[nombre.trim().toLowerCase()];
  return PALETAS[k ?? ORDEN_PALETAS[idx % ORDEN_PALETAS.length]];
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

export default function StockHuevosClasificacion() {
  const [tipos, setTipos] = useState<TipoHuevo[]>([]);
  const [clasifs, setClasifs] = useState<ClasifLite[]>([]);
  const [acumulador, setAcumulador] = useState<Record<string, number>>({});
  const [stockCentral, setStockCentral] = useState<Map<string, number>>(new Map());
  const [stockAbasto, setStockAbasto] = useState<Map<string, number>>(new Map());
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const [jT, jC, jS] = await Promise.all([
        getJson<{ data?: { tipos?: TipoHuevo[] } }>("/api/granja/tipos-huevo"),
        getJson<{ data?: { clasificaciones?: ClasifLite[] } }>("/api/granja/clasificaciones"),
        getJson<{ data?: { acumulador?: Record<string, number> } }>("/api/granja/sueltos"),
      ]);
      if (cancel) return;
      if (!jT || !jS) setError("No se pudo cargar el stock de huevos. Reintentá en unos segundos.");
      setTipos(jT?.data?.tipos ?? []);
      setClasifs(jC?.data?.clasificaciones ?? []);
      setAcumulador(jS?.data?.acumulador ?? {});
      try {
        const dr = await fetchDepositos();
        if (dr.ok) {
          const central = dr.data.depositos.find((d) => d.codigo === "CENTRAL");
          const abasto = dr.data.depositos.find((d) => d.codigo === "ABASTO-N");
          const [csr, asr] = await Promise.all([
            central ? fetchStockDeposito(central.id) : Promise.resolve({ ok: false as const, error: "" }),
            abasto ? fetchStockDeposito(abasto.id) : Promise.resolve({ ok: false as const, error: "" }),
          ]);
          if (!cancel && csr.ok) setStockCentral(new Map(csr.data.items.map((it) => [it.producto_id, Number(it.stock) || 0])));
          if (!cancel && asr.ok) setStockAbasto(new Map(asr.data.items.map((it) => [it.producto_id, Number(it.stock) || 0])));
        }
      } catch { /* no fatal */ }
      if (!cancel) setCargando(false);
    })();
    return () => { cancel = true; };
  }, []);

  const totalesPorTipo = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of clasifs) for (const d of c.detalle ?? []) {
      m.set(d.tipo_huevo_id, (m.get(d.tipo_huevo_id) ?? 0) + Number(d.cantidad || 0));
    }
    return tipos.map((t) => {
      const huevos = m.get(t.id) ?? 0;
      const pid = t.producto_id ?? null;
      return {
        id: t.id, nombre: t.nombre, huevos,
        planchas: Math.floor(huevos / HUEVOS_POR_PLANCHA),
        productoId: pid,
        central: pid ? stockCentral.get(pid) ?? 0 : null,
        abasto: pid ? stockAbasto.get(pid) ?? 0 : null,
      };
    });
  }, [clasifs, tipos, stockCentral, stockAbasto]);

  const totalSueltos = Object.values(acumulador).reduce((s, n) => s + (n || 0), 0);

  if (cargando) return <p className="py-10 text-center text-sm text-slate-400">Cargando stock de huevos…</p>;

  return (
    <div className="space-y-6">
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-amber-100 to-amber-50 text-amber-700 ring-1 ring-amber-200/60">
                <PiggyBank className="h-3.5 w-3.5" />
              </span>
              Huevos sueltos acumulados
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Los sobrantes de cada clasificación se acumulan por tipo. Al llegar a 30, se arma una plancha automáticamente y va al inventario.
            </p>
          </div>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
            {totalSueltos} sueltos en total
          </span>
        </div>
        {tipos.length === 0 ? (
          <p className="text-xs italic text-slate-400">Todavía no hay tipos de huevo definidos.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {tipos.map((t, idx) => {
              const cant = acumulador[t.id] ?? 0;
              const pct = Math.min(100, (cant / HUEVOS_POR_PLANCHA) * 100);
              const p = paletaDe(t.nombre, idx);
              return (
                <div key={t.id} className={`rounded-xl border bg-gradient-to-br ${p.grad} ${p.border} p-3 shadow-sm`}>
                  <p className={`text-xs font-bold uppercase tracking-wide ${p.text}`}>{t.nombre}</p>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <p className={`text-2xl font-bold tabular-nums leading-none ${p.text}`}>{cant}</p>
                    <p className={`text-[10px] font-medium ${p.text} opacity-70`}>/ 30 huevos</p>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/60">
                    <div className={`h-full ${p.bar}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className={`mt-1 text-[10px] ${p.text} opacity-80`}>
                    {cant === 0 ? "Sin sueltos" : cant >= HUEVOS_POR_PLANCHA ? "¡Plancha lista!" : `Faltan ${HUEVOS_POR_PLANCHA - cant} para plancha`}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Egg className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-700">Cantidad de huevos según clasificación</h2>
          <span className="ml-auto text-xs text-slate-500">Central/Abasto es el stock actual en cada depósito (planchas de 30), no se suma al acumulado.</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {totalesPorTipo.map((t) => (
            <div key={t.id} className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{t.nombre}</div>
              {t.productoId ? (
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[10px] font-medium text-slate-500">Central</div>
                    <div className="text-2xl font-bold leading-tight tabular-nums text-slate-800">{fmt(t.central ?? 0)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-medium text-slate-500">Abasto</div>
                    <div className="text-2xl font-bold leading-tight tabular-nums text-slate-800">{fmt(t.abasto ?? 0)}</div>
                  </div>
                  <div className="col-span-2 -mt-1 text-[10px] text-slate-400">planchas en stock actual</div>
                </div>
              ) : (
                <div className="mt-1 text-xs italic text-slate-400">sin producto</div>
              )}
              <div className="mt-2 border-t border-slate-200/70 pt-1 text-[10px] leading-tight tabular-nums text-slate-500">
                <span className="font-semibold uppercase">Acumulado:</span>{" "}
                {fmt(t.huevos)} huevos · {fmt(t.planchas)} plancha{t.planchas === 1 ? "" : "s"}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
