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
      <div className={`rounded border px-2 py-1.5 text-xs ${d === "ACCEPTÉ" ? "border-emerald-500/50 bg-emerald-500/10 text-[#1e7b34]" : d === "REFUSÉ" ? "border-red-500/50 bg-red-500/10 text-[#b42318]" : "border-ink/15 bg-cream/80 text-ink/80"}`}>
        MilkScan AI · {b?.id} : {sim.finished ? `production terminée${d ? ` (lait ${d})` : ""}` : d === "ACCEPTÉ" ? "lait ACCEPTÉ ✓ — production en cours" : d === "REFUSÉ" ? "lait REFUSÉ ✕" : sim.cip.active ? "nettoyage en cours…" : "—"}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => decide(true)}
        className={`flex items-center justify-center gap-2 rounded-md border border-emerald-400 bg-emerald-600 font-bold text-white transition hover:bg-emerald-500 ${big ? "px-4 py-3 text-sm" : "px-3 py-2 text-xs"}`}
      >
        <CheckCircle2 className={big ? "h-5 w-5" : "h-4 w-4"} />
        MilkScan AI : lait ACCEPTÉ — lancer la production ({b.id})
      </button>
      <button
        type="button"
        onClick={() => decide(false)}
        className="flex items-center justify-center gap-1.5 rounded border border-red-500/70 bg-red-100/70 px-2 py-1 text-[11px] font-semibold text-[#b42318] hover:bg-red-100/70"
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
  const lineTone = sim.line === "propre" ? "text-[#1e7b34]" : sim.line === "nettoyage" ? "text-[#5d636b]" : sim.line === "à nettoyer" ? "text-[#b42318]" : "text-[#1c1f23]";
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={start}
        disabled={!!why}
        title={why ?? "Lancer le cycle de nettoyage en place (NEP)"}
        className={`flex items-center justify-center gap-2 rounded-md border border-[#1c1f23] bg-[#1c1f23] font-bold text-ink shadow-lg shadow-[#1c1f23]/40 transition hover:bg-[#1c1f23] disabled:cursor-not-allowed disabled:opacity-40 ${big ? "px-4 py-2.5 text-sm" : "px-3 py-1.5 text-xs"}`}
      >
        <Droplets className={big ? "h-5 w-5" : "h-4 w-4"} />
        {c.active ? `Nettoyage NEP en cours (${Math.round(cipProgress(sim) * 100)} %)` : "Nettoyage NEP de la ligne"}
      </button>
      {c.active && (
        <>
          <div className="h-1.5 overflow-hidden rounded bg-cream">
            <div className="h-full bg-[#1c1f23]" style={{ width: `${Math.round(cipProgress(sim) * 100)}%` }} />
          </div>
          <div className="text-[11px] text-[#5d636b]">
            Phase {c.phase + 1}/{CIP_PHASES.length} : {CIP_PHASES[c.phase].label} · {c.temp.toFixed(0)} °C · {c.cond.toFixed(1)} mS/cm
          </div>
        </>
      )}
      <div className="text-[11px] text-ink/68">
        Ligne : <span className={`font-semibold uppercase ${lineTone}`}>{sim.line}</span>
        {why && !c.active ? <span className="text-ink/60"> — {why}</span> : null}
      </div>
    </div>
  );
}
