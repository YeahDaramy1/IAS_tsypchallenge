"use client";

import { useEffect, useState } from "react";
import { PageTitle } from "./SectionHero";
import { Dot, Panel, fmtDateTime, type Tone } from "./ui";

// Lots archivés automatiquement à la fin de chaque scénario complet du jumeau numérique 3D (données simulées).
interface ArchiveEvent {
  id: number;
  clock: string;
  level: "info" | "ok" | "warn" | "alarm";
  text: string;
  equipmentId?: string | null;
}
interface ArchiveEntry {
  sessionId: string;
  batchId: string;
  archivedAt: string;
  scenarioName: string | null;
  batch: {
    farm: string;
    volume: number;
    milkscan: string | null;
    pasteurization: string;
    diversions: number;
    tankId: string | null;
    verification: string | null;
    release: string;
  };
  events: ArchiveEvent[];
}

const API = `${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "")}/api/v1/twin`;
const releaseLabel = (r: string) => r.replace(/_/g, " ");
const keyOf = (a: ArchiveEntry) => `${a.sessionId}/${a.batchId}`;
const releaseTone = (r: string): Tone => (r === "LIBÉRÉ" ? "ok" : /REJET|BLOQU|NON/.test(r) ? "alarm" : "warn");

export default function LotArchive() {
  const [rows, setRows] = useState<ArchiveEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch(`${API}/archive?limit=200`)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json() as Promise<ArchiveEntry[]>;
        })
        .then((a) => {
          if (stop) return;
          setRows(a);
          setError(null);
        })
        .catch(() => !stop && setError("API injoignable : l'archive des lots ne peut pas être chargée."));
    void load();
    // Un scénario qui se termine pendant la consultation apparaît sans recharger la page
    const h = window.setInterval(load, 10000);
    return () => {
      stop = true;
      window.clearInterval(h);
    };
  }, []);

  const current = rows.find((r) => keyOf(r) === selected) ?? rows[0] ?? null;

  return (
    <div className="space-y-6">
      <PageTitle>Archive des lots</PageTitle>
      {error && <p className="border-l-2 border-[#c4373d] bg-[#ffffff] px-4 py-3 text-[13px] text-[#b3262c]">{error}</p>}

      <div className="grid gap-6 xl:grid-cols-12">
        <Panel title="Lots archivés" meta={rows.length} className="xl:col-span-4" flush>
          <div className="max-h-[70vh] overflow-y-auto">
            {rows.length === 0 && !error && (
              <p className="px-4 py-3 text-[13px] text-ink/60">
                Aucun lot archivé. Un lot est archivé automatiquement quand un scénario du jumeau numérique 3D est terminé.
              </p>
            )}
            {rows.map((r) => {
              const active = current && keyOf(r) === keyOf(current);
              return (
                <button
                  key={keyOf(r)}
                  type="button"
                  onClick={() => setSelected(keyOf(r))}
                  className={`flex w-full items-start gap-3 border-t border-ink/[0.07] px-4 py-3 text-left first:border-t-0 ${active ? "bg-[#0369a1]/[0.06]" : "hover:bg-ink/[0.03]"}`}
                >
                  <span className="mt-[7px]">
                    <Dot t={releaseTone(r.batch.release)} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[12.5px] text-ink">{r.batchId}</span>
                      <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68">{releaseLabel(r.batch.release)}</span>
                    </span>
                    <span className="block truncate text-[12px] text-ink/68">{r.scenarioName ?? "Scénario inconnu"}</span>
                    <span className="block font-mono text-[11px] text-ink/55">{fmtDateTime(r.archivedAt)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Panel>

        <div className="space-y-6 xl:col-span-8">
          {current && (
            <>
              <Panel title={`Lot ${current.batchId}`} meta={fmtDateTime(current.archivedAt)}>
                <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    ["Scénario", current.scenarioName ?? "—"],
                    ["Ferme", current.batch.farm],
                    ["Volume", `${current.batch.volume} L`],
                    ["MilkScan AI", current.batch.milkscan ?? "—"],
                    ["Pasteurisation", current.batch.pasteurization],
                    ["Dérivations", String(current.batch.diversions)],
                    ["Cuve", current.batch.tankId ?? "—"],
                    ["Vérification", current.batch.verification ?? "—"],
                    ["Statut", releaseLabel(current.batch.release)],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/55">{k}</dt>
                      <dd className="text-ink/90">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Panel>

              <Panel title="Événements du scénario" meta={current.events.length} flush>
                <div className="max-h-[50vh] overflow-y-auto px-4 py-1 font-mono text-[11.5px]">
                  {current.events.map((e) => (
                    <div key={e.id} className="flex gap-3 border-t border-ink/[0.07] py-1.5 first:border-t-0">
                      <span className="shrink-0 tabular-nums text-ink/55">{e.clock}</span>
                      <span
                        className={`flex-1 ${e.level === "alarm" ? "text-[#b3262c]" : e.level === "info" ? "text-ink/68" : "text-ink/90"}`}
                      >
                        {e.text}
                      </span>
                      {e.equipmentId && <span className="shrink-0 text-ink/55">{e.equipmentId}</span>}
                    </div>
                  ))}
                </div>
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
