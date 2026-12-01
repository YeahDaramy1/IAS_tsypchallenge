"use client";

import { CheckCircle2, Droplets, XCircle } from "lucide-react";
import { CIP_PHASES, cipBlockReason, cipProgress } from "../../_lib/engine";
import { useSim } from "../../_lib/store";

/** Boutons opérateur : décision MilkScan AI (lance la production) et nettoyage NEP. */
export function MilkScanButtons({ big = false }: { big?: boolean }) {
  const sim = useSim((s) => s.sim);
  const decide = useSim((s) => s.milkscanDecision);
  const b = sim.batches[sim.proc.batchIndex];
  const waiting = !sim.finished && !sim.emergency && !sim.cip.active && sim.proc.stage === 0 && !b.milkscan;
  if (!waiting) {
    const d = b?.milkscan?.decision;
    return (
      <div className={`rounded border px-2 py-1.5 text-xs ${d === "ACCEPTÉ" ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-200" : d === "REFUSÉ" ? "border-red-500/50 bg-red-500/10 text-red-200" : "border-slate-700 bg-slate-900/80 text-slate-300"}`}>
        MilkScan AI · {b?.id} : {sim.finished ? `production terminée${d ? ` (lait ${d})` : ""}` : d === "ACCEPTÉ" ? "lait ACCEPTÉ ✓ — production en cours" : d === "REFUSÉ" ? "lait REFUSÉ ✕" : sim.cip.active ? "nettoyage en cours…" : "—"}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => decide(true)}
        className={`flex items-center justify-center gap-2 rounded-md border border-emerald-400 bg-emerald-600 font-bold text-white shadow-lg shadow-emerald-900/40 transition hover:bg-emerald-500 ${big ? "px-4 py-3 text-sm" : "px-3 py-2 text-xs"}`}
      >
        <CheckCircle2 className={big ? "h-5 w-5" : "h-4 w-4"} />
        MilkScan AI : lait ACCEPTÉ — lancer la production ({b.id})
      </button>
      <button
        type="button"
        onClick={() => decide(false)}
        className="flex items-center justify-center gap-1.5 rounded border border-red-500/70 bg-red-950/70 px-2 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-900/70"
      >
        <XCircle className="h-3.5 w-3.5" /> MilkScan AI : lait refusé (camion non dépoté)
      </button>
    </div>
  );
}

export function CleaningButton({ big = false }: { big?: boolean }) {
  const sim = useSim((s) => s.sim);
  const start = useSim((s) => s.startCleaning);
  const why = cipBlockReason(sim);
  const c = sim.cip;
  const lineTone = sim.line === "propre" ? "text-emerald-300" : sim.line === "nettoyage" ? "text-violet-300" : sim.line === "à nettoyer" ? "text-red-300" : "text-sky-300";
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={start}
        disabled={!!why}
        title={why ?? "Lancer le cycle de nettoyage en place (NEP)"}
        className={`flex items-center justify-center gap-2 rounded-md border border-violet-400 bg-violet-600 font-bold text-white shadow-lg shadow-violet-900/40 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 ${big ? "px-4 py-2.5 text-sm" : "px-3 py-1.5 text-xs"}`}
      >
        <Droplets className={big ? "h-5 w-5" : "h-4 w-4"} />
        {c.active ? `Nettoyage NEP en cours (${Math.round(cipProgress(sim) * 100)} %)` : "Nettoyage NEP de la ligne"}
      </button>
      {c.active && (
        <>
          <div className="h-1.5 overflow-hidden rounded bg-slate-800">
            <div className="h-full bg-violet-500" style={{ width: `${Math.round(cipProgress(sim) * 100)}%` }} />
          </div>
          <div className="text-[11px] text-violet-200">
            Phase {c.phase + 1}/{CIP_PHASES.length} : {CIP_PHASES[c.phase].label} · {c.temp.toFixed(0)} °C · {c.cond.toFixed(1)} mS/cm
          </div>
        </>
      )}
      <div className="text-[11px] text-slate-400">
        Ligne : <span className={`font-semibold uppercase ${lineTone}`}>{sim.line}</span>
        {why && !c.active ? <span className="text-slate-500"> — {why}</span> : null}
      </div>
    </div>
  );
}
