"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { batchReasons, sortBatches, type BatchOutcomeInput } from "@/lib/batchOutcome";
import type { Batch } from "../../_lib/types";

/** Lot de la simulation → forme commune utilisée aussi par le tableau de bord. */
const toInput = (b: Batch): BatchOutcomeInput => ({
  id: b.id,
  farm: b.farm,
  volume: b.volumeInitial,
  milkscan: b.milkscan?.decision ?? null,
  pasteurization: b.pasteurization.status,
  diversions: b.pasteurization.diversions,
  exposedVolume: b.pasteurization.exposedVolume,
  verification: b.lab2 ? `labo ${b.lab2}` : (b.screening2?.decision ?? null),
  release: b.arrivalTime === null ? "À VENIR" : b.release,
  stages: b.stages,
});

/** Bilan de fin de production : lots affectés puis lots bons. */
export function BatchResults({ batches }: { batches: Batch[] }) {
  const { good, affected, goodVolume, affectedVolume } = sortBatches(batches.map(toInput));
  const group = (kind: "affected" | "good", list: BatchOutcomeInput[], volume: number) => {
    const bad = kind === "affected";
    return (
      <section className={`rounded-md border-2 bg-white ${bad ? "border-[#d9a3a6]" : "border-[#a9c9dd]"}`}>
        <header className={`flex items-center justify-between gap-2 px-3 py-2 ${bad ? "bg-[#fbeeee] text-[#a3242a]" : "bg-[#eaf3f9] text-[#035a8a]"}`}>
          <span className="flex items-center gap-1.5 text-[15px] font-semibold">
            {bad ? <XCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            {bad ? "Lots affectés" : "Lots bons"}
          </span>
          <span className="font-mono text-[13px] tabular-nums">
            {list.length} · {volume.toLocaleString("fr-FR")} L
          </span>
        </header>
        {list.length ? (
          <ul className="divide-y divide-[#e3e5e8]">
            {list.map((b) => (
              <li key={b.id} className="px-3 py-2">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-[14px] font-semibold text-[#1c1f23]">{b.id}</span>
                  <span className="font-mono text-[13px] tabular-nums text-[#5d636b]">{b.volume.toLocaleString("fr-FR")} L</span>
                </p>
                <p className="text-[13px] text-[#5d636b]">{b.farm}</p>
                {batchReasons(b).map((r) => (
                  <p key={r} className={`text-[13px] ${bad ? "text-[#a3242a]" : "text-[#5d636b]"}`}>
                    {r}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-2 text-[13px] text-[#5d636b]">{bad ? "Aucun lot affecté." : "Aucun lot libéré."}</p>
        )}
      </section>
    );
  };
  return (
    <div className="space-y-3">
      {group("affected", affected, affectedVolume)}
      {group("good", good, goodVolume)}
    </div>
  );
}
