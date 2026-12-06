"use client";

import { useEffect, useState } from "react";
import { AppReveal } from "./Reveal";
import { PageTitle } from "./SectionHero";
import { Dot, Label, Panel, SourceTag, fmtDateTime } from "./ui";
import { apiGet } from "@/lib/platform-api";

interface LotRow {
  lotId: string;
  sessionId: string | null;
  source: string;
  startEventId: string | null;
  sampleId: string | null;
  release: string | null;
  tankId: string | null;
  updatedAt: string | null;
}
interface Node {
  kind: string;
  id: string;
  label: string;
  assetTag: string;
  source: string;
  at?: string | null;
  readings?: { quantity: string; value: number | null; unit: string; status?: string }[];
  stages?: string[] | null;
}
interface Genealogy {
  lotId: string;
  sessionId: string | null;
  nodes: Node[];
  manualEvents: { id: string; kind: string; assetTag: string; eventTime: string; author: string; note: string | null }[];
  missing: string[];
}

const KIND_LABEL: Record<string, string> = {
  tanker: "Camion", sample: "Échantillon", evaluation: "Évaluation ESP32", production_start: "production_start", lot: "Lot", tank: "Cuve", verification: "Vérification", release: "Libération",
};

/** Lot genealogy: tanker → sample → evaluation → production_start → lot → storage tank → verification → release. */
export default function Genealogy() {
  const [lots, setLots] = useState<LotRow[]>([]);
  const [sel, setSel] = useState<LotRow | null>(null);
  const [g, setG] = useState<Genealogy | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<LotRow[]>("/lots")
      .then((l) => {
        setLots(l);
        setSel(l.find((x) => x.startEventId) ?? l[0] ?? null);
      })
      .catch(() => setError("API injoignable"));
  }, []);

  useEffect(() => {
    if (!sel) return;
    let stop = false;
    apiGet<Genealogy>(`/lots/${encodeURIComponent(sel.lotId)}/genealogy${sel.sessionId ? `?session=${encodeURIComponent(sel.sessionId)}` : ""}`)
      .then((d) => !stop && setG(d))
      .catch(() => !stop && setError("Généalogie indisponible"));
    return () => {
      stop = true;
    };
  }, [sel]);

  return (
    <div className="space-y-8 text-ink">
      <PageTitle>Généalogie des lots</PageTitle>
      {error && <p className="border-l-2 border-[#c4373d] bg-[#ffffff] px-4 py-3 text-[13px] text-[#b3262c]">{error}</p>}

      <div className="grid gap-6 xl:grid-cols-12">
        <Panel title="Lots" meta={lots.length} className="xl:col-span-4" flush>
          <div className="max-h-[560px] overflow-y-auto">
            {lots.map((l, i) => {
              const on = sel?.lotId === l.lotId && sel?.sessionId === l.sessionId;
              return (
                <button
                  key={`${l.lotId}-${l.sessionId}-${i}`}
                  type="button"
                  onClick={() => setSel(l)}
                  className={`relative flex w-full items-center gap-3 border-t border-ink/[0.08] px-4 py-3 text-left transition-colors first:border-t-0 hover:bg-ink/[0.024] ${on ? "bg-ink/[0.04] before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-[#0369a1]" : ""}`}
                >
                  <span className="font-mono text-[12.5px] text-ink">{l.lotId}</span>
                  {l.startEventId ? <SourceTag source="physical_iot" /> : <SourceTag source={l.source} />}
                  <span className="ml-auto text-right">
                    <span className="block font-mono text-[11px] uppercase tracking-[0.1em] text-ink/68">{l.release ?? "—"}</span>
                    <span className="block font-mono text-[11px] tabular-nums text-ink/55">{fmtDateTime(l.updatedAt)}</span>
                  </span>
                </button>
              );
            })}
            {!lots.length && <p className="px-4 py-10 text-center text-[13px] text-ink/55">Aucun lot enregistré.</p>}
          </div>
        </Panel>

        <div className="space-y-6 xl:col-span-8">
          {g && (
            <AppReveal key={`${g.lotId}-${g.sessionId}`}>
              <div className="app-panel border border-ink/[0.11] bg-[#ffffff] p-4">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-[22px] font-light tracking-[-0.02em]">{g.lotId}</h2>
                  <span className="font-mono text-[10.5px] text-ink/55">{g.sessionId ? `session ${g.sessionId.slice(0, 8)}…` : "sans session"}</span>
                </div>
                <ol className="relative space-y-0">
                  {g.nodes.map((n, i) => (
                    <li key={`${n.kind}-${n.id}`} className="app-rise relative flex gap-4 pb-5 last:pb-0" style={{ ["--i" as string]: i }}>
                      <div className="flex flex-col items-center">
                        <span className={`mt-1 size-[9px] ${n.kind === "production_start" || n.kind === "lot" ? "bg-[#0369a1]" : "border border-ink/60 bg-milk"}`} />
                        {i < g.nodes.length - 1 && <span className="mt-1 w-px flex-1 bg-ink/[0.096]" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Label>{KIND_LABEL[n.kind] ?? n.kind}</Label>
                          <SourceTag source={n.source} />
                          <span className="font-mono text-[10.5px] text-ink/55">{n.assetTag}</span>
                          {n.at && <span className="ml-auto font-mono text-[10.5px] tabular-nums text-ink/55">{fmtDateTime(n.at)}</span>}
                        </div>
                        <p className="mt-1 text-[14px] text-ink">
                          <span className="font-mono text-ink/80">{n.id}</span> <span className="text-ink/68">· {n.label}</span>
                        </p>
                        {n.readings && (
                          <p className="mt-1 font-mono text-[11.5px] text-ink/68">
                            {n.readings.map((r) => `${r.quantity} ${r.value ?? "—"} ${r.unit}${r.status && r.status !== "valid" ? ` (${r.status})` : ""}`).join(" · ")}
                          </p>
                        )}
                        {n.stages && <p className="mt-1 font-mono text-[11px] text-ink/55">étapes : {n.stages.join(" → ")}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </AppReveal>
          )}
          {g && g.manualEvents.length > 0 && (
            <Panel title="Interventions rattachées au lot" meta={g.manualEvents.length} flush>
              {g.manualEvents.map((m) => (
                <div key={m.id} className="flex items-center gap-3 border-t border-ink/[0.08] px-4 py-2.5 text-[12.5px] first:border-t-0">
                  <Dot t="default" />
                  <span className="text-ink">{m.kind}</span>
                  <span className="font-mono text-ink/68">{m.assetTag}</span>
                  <span className="text-ink/68">{m.note}</span>
                  <span className="ml-auto font-mono text-[11px] text-ink/55">{fmtDateTime(m.eventTime)} · {m.author}</span>
                </div>
              ))}
            </Panel>
          )}
          {g && g.missing.length > 0 && (
            <ul className="space-y-1 border-l-2 border-ink/24 pl-4 text-[12.5px] text-ink/68">
              {g.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
