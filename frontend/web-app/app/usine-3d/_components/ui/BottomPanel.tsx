"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { STORAGE_TANKS } from "../../_lib/engine";
import { DECISION_LABEL } from "../../_lib/rules";
import { STAGES, clock } from "../../_lib/scenarios";
import { useSim, type BottomTab } from "../../_lib/store";
import type { Batch, SimState } from "../../_lib/types";
import { Badge, KV, fmt, releaseLabel, releaseTone } from "./common";

const TABS: { key: BottomTab; label: string }[] = [
  { key: "events", label: "Journal d'événements" },
  { key: "telemetry", label: "Télémétrie" },
  { key: "dashboard", label: "Tableau de bord des lots" },
  { key: "trace", label: "Traçabilité" },
];

const axis = { stroke: "#8a96a3", fontSize: 10 };
const tip = { contentStyle: { background: "#ffffff", border: "1px solid #d9d2c3", fontSize: 11 }, labelStyle: { color: "#5b6672" } };

export function BottomPanel() {
  const ui = useSim((s) => s.ui);
  const setUI = useSim((s) => s.setUI);
  return (
    <div className={`flex shrink-0 flex-col border-t border-ink/10 bg-white ${ui.bottomOpen ? "h-72" : "h-11"}`}>
      <div className="flex h-11 items-center gap-1 border-b border-ink/10 px-3">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setUI({ bottomTab: t.key, bottomOpen: true })}
            className={`rounded-md px-3 py-1.5 text-[15px] font-medium ${ui.bottomTab === t.key && ui.bottomOpen ? "bg-cream text-[#1c1f23]" : "text-ink/68 hover:text-ink/90"}`}
          >
            {t.label}
          </button>
        ))}
        <button type="button" className="ml-auto text-ink/68 hover:text-ink" onClick={() => setUI({ bottomOpen: !ui.bottomOpen })} aria-label="Replier le panneau">
          {ui.bottomOpen ? <ChevronDown className="h-5 w-5" /> : <ChevronUp className="h-5 w-5" />}
        </button>
      </div>
      {ui.bottomOpen && (
        <div className="min-h-0 flex-1 overflow-hidden">
          {ui.bottomTab === "events" && <Events />}
          {ui.bottomTab === "telemetry" && <Telemetry />}
          {ui.bottomTab === "dashboard" && <Dashboard />}
          {ui.bottomTab === "trace" && <Trace />}
        </div>
      )}
    </div>
  );
}

function Events() {
  const events = useSim((s) => s.sim.events);
  const focusObject = useSim((s) => s.focusObject);
  const [filter, setFilter] = useState<"all" | "warn">("all");
  const list = useMemo(() => [...events].reverse().filter((e) => filter === "all" || e.level === "warn" || e.level === "alarm"), [events, filter]);
  const color = { info: "text-ink/80", ok: "text-[#1e7b34]", warn: "text-[#1c1f23]", alarm: "text-[#b42318]" };
  return (
    <div className="flex h-full flex-col">
      <div className="flex gap-2 px-3 py-1 text-[11px] text-ink/68">
        <label className="flex items-center gap-1">
          <input type="radio" checked={filter === "all"} onChange={() => setFilter("all")} /> Tous
        </label>
        <label className="flex items-center gap-1">
          <input type="radio" checked={filter === "warn"} onChange={() => setFilter("warn")} /> Alarmes / avertissements
        </label>
        <span className="ml-auto">{events.length} événements</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2 font-mono text-[11px]">
        {list.map((e) => (
          <div key={e.id} className={`flex gap-2 border-b border-ink/10 py-0.5 ${color[e.level]}`}>
            <span className="text-ink/60">{clock(e.t)}</span>
            <span className="w-10 shrink-0 uppercase">{e.level === "alarm" ? "ALARM" : e.level}</span>
            <span className="flex-1">{e.text}</span>
            {e.equipmentId && (
              <button type="button" className="text-[#5d636b] hover:underline" onClick={() => focusObject(e.equipmentId!)}>
                {e.equipmentId}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Telemetry() {
  const data = useSim((s) => s.sim.telemetry);
  const req = useSim((s) => s.sim.rules.requiredTemp);
  const d = data;
  return (
    <div className="grid h-full grid-cols-2 gap-2 p-2">
      <div className="flex min-h-0 flex-col rounded border border-ink/10 p-1">
        <div className="px-1 text-[11px] font-semibold text-ink/68">Températures (°C) — simulées</div>
        <div className="min-h-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={d} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid stroke="#e2e5e8" />
              <XAxis dataKey="t" {...axis} tickFormatter={(v) => `${Math.round(v)}s`} />
              <YAxis {...axis} domain={[0, 90]} />
              <Tooltip {...tip} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <ReferenceLine y={req} stroke="#ef4444" strokeDasharray="4 3" label={{ value: `T requise ${req} °C`, fill: "#f87171", fontSize: 10, position: "insideTopLeft" }} />
              <Line type="monotone" dataKey="holdTemp" name="Sortie chambreur" stroke="#ff8a2a" dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="hwTemp" name="Eau chaude" stroke="#ff4d1a" dot={false} strokeDasharray="3 2" isAnimationActive={false} />
              <Line type="monotone" dataKey="regenOut" name="Sortie régénération" stroke="#ffd59a" dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="coolerOut" name="Tank tampon" stroke="#7dd3fc" dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="flex min-h-0 flex-col rounded border border-ink/10 p-1">
        <div className="px-1 text-[11px] font-semibold text-ink/68">Débits (L/h) — simulés</div>
        <div className="min-h-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={d} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#e2e5e8" />
              <XAxis dataKey="t" {...axis} tickFormatter={(v) => `${Math.round(v)}s`} />
              <YAxis {...axis} />
              <Tooltip {...tip} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Line type="stepAfter" dataKey="receptionFlow" name="Réception" stroke="#172536" dot={false} isAnimationActive={false} />
              <Line type="stepAfter" dataKey="feedFlow" name="Pasteurisateur" stroke="#38bdf8" dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

const statusColor = (b: Batch) => (b.release === "LIBÉRÉ" ? "#22c55e" : b.release === "REJETÉ" ? "#ef4444" : "#f59e0b");

function Dashboard() {
  const sim = useSim((s) => s.sim);
  const focusObject = useSim((s) => s.focusObject);
  const arrived = sim.batches.filter((b) => b.arrivalTime !== null);
  const released = arrived.filter((b) => b.release === "LIBÉRÉ" && b.releaseTime !== null).length;
  const rejected = arrived.filter((b) => b.release === "REJETÉ").length;
  const hold = arrived.length - released - rejected;
  const processed = sim.batches.filter((b) => b.pasteurization.status === "conforme").reduce((a, b) => a + b.volumeInitial, 0);
  const pasteurized = sim.batches.filter((b) => b.pasteurization.status !== "non commencée");
  const compliant = pasteurized.filter((b) => b.pasteurization.status === "conforme").length;
  const diversions = sim.batches.reduce((a, b) => a + b.pasteurization.diversions, 0);
  const tankData = [...STORAGE_TANKS, "TK-401"].map((id) => ({ id, pct: Math.round((sim.tanks[id].volume / sim.tanks[id].capacity) * 100), batch: sim.tanks[id].batchId ?? "vide" }));
  const volData = sim.batches.map((b) => ({ id: b.id, volume: b.volumeInitial, fill: statusColor(b), status: releaseLabel(b.release) }));
  return (
    <div className="grid h-full grid-cols-[12rem_minmax(0,1fr)_11rem_11rem] gap-2 p-2">
      <div className="space-y-1 overflow-y-auto rounded border border-ink/10 p-2">
        <KV k="Lots arrivés" v={`${arrived.length} / ${sim.batches.length}`} />
        <KV k="Libérés" v={released} tone="ok" />
        <KV k="Rejetés" v={rejected} tone={rejected ? "alarm" : undefined} />
        <KV k="En attente / en cours" v={hold} tone={hold ? "warn" : undefined} />
        <KV k="Volume pasteurisé" v={`${processed.toLocaleString("fr-FR")} L`} tone="info" />
        <KV k="Conformité pasteurisation" v={pasteurized.length ? `${compliant}/${pasteurized.length} lots` : "—"} />
        <KV k="Dérivations totales" v={diversions} tone={diversions ? "warn" : undefined} />
        <p className="pt-1 text-[11px] text-[#1c1f23]/80">Valeurs simulées.</p>
      </div>
      <div className="min-h-0 overflow-auto rounded border border-ink/10">
        <table className="w-full whitespace-nowrap text-left text-[11px]">
          <thead className="sticky top-0 bg-cream text-ink/68">
            <tr>
              {["Lot", "Ferme", "Vol. (L)", "MilkScan AI", "Pasteurisation", "Cuve", "Station 2", "Statut", "Libération"].map((h) => (
                <th key={h} className="px-2 py-1 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sim.batches.map((b, i) => (
              <tr
                key={b.id}
                onClick={() => focusObject(b.tankId ?? b.targetTank ?? "TK-101")}
                className={`cursor-pointer border-t border-ink/10 hover:bg-cream/80 ${i === sim.proc.batchIndex ? "bg-[#eceef0]/40" : ""}`}
                title="Cliquer pour cibler la cuve en 3D"
              >
                <td className="px-2 py-1 font-mono text-[#1c1f23]">{b.id}</td>
                <td className="px-2 py-1 text-ink/80">{b.farm}</td>
                <td className="px-2 py-1 font-mono">{b.volumeInitial}</td>
                <td className="px-2 py-1">{b.milkscan ? b.milkscan.decision : "—"}</td>
                <td className="px-2 py-1">
                  {b.pasteurization.status}
                  {b.pasteurization.diversions ? ` (${b.pasteurization.diversions} dériv.)` : ""}
                </td>
                <td className="px-2 py-1 font-mono">{b.tankId ?? (b.targetTank ? `→${b.targetTank}` : "—")}</td>
                <td className="px-2 py-1">{b.screening2 ? DECISION_LABEL[b.screening2.decision].split(" ")[0] + (b.lab2 ? `→${b.lab2}` : "") : "—"}</td>
                <td className="px-2 py-1">
                  <Badge tone={b.arrivalTime === null ? "default" : releaseTone(b.release)}>{b.arrivalTime === null ? "à venir" : releaseLabel(b.release)}</Badge>
                </td>
                <td className="px-2 py-1 font-mono">{b.releaseTime !== null ? clock(b.releaseTime) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex min-h-0 flex-col rounded border border-ink/10 p-1">
        <div className="px-1 text-[11px] font-semibold text-ink/68">Occupation des cuves (%)</div>
        <div className="min-h-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={tankData} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
              <CartesianGrid stroke="#e2e5e8" />
              <XAxis dataKey="id" {...axis} />
              <YAxis {...axis} domain={[0, 100]} />
              <Tooltip {...tip} formatter={(v, _n, p) => [`${v} % (${(p.payload as { batch: string }).batch})`, "Occupation"]} />
              <Bar dataKey="pct" isAnimationActive={false}>
                {tankData.map((t) => (
                  <Cell key={t.id} fill={t.id === "TK-401" ? "#38bdf8" : "#a78bfa"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="flex min-h-0 flex-col rounded border border-ink/10 p-1">
        <div className="px-1 text-[11px] font-semibold text-ink/68">Volume par lot (couleur = statut)</div>
        <div className="min-h-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={volData} margin={{ top: 6, right: 6, left: -10, bottom: 0 }}>
              <CartesianGrid stroke="#e2e5e8" />
              <XAxis dataKey="id" {...axis} />
              <YAxis {...axis} />
              <Tooltip {...tip} formatter={(v, _n, p) => [`${v} L — ${(p.payload as { status: string }).status}`, "Volume"]} />
              <Bar dataKey="volume" isAnimationActive={false}>
                {volData.map((t) => (
                  <Cell key={t.id} fill={t.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function Trace() {
  const sim = useSim((s) => s.sim);
  const [sel, setSel] = useState<string | null>(null);
  const b = sim.batches.find((x) => x.id === sel) ?? sim.batches[sim.proc.batchIndex];
  return (
    <div className="flex h-full gap-2 p-2">
      <div className="flex w-32 shrink-0 flex-col gap-1">
        {sim.batches.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setSel(x.id)}
            className={`rounded border px-2 py-1 text-left text-xs ${x.id === b.id ? "border-[#1c1f23] bg-[#eceef0]/50 text-[#eceef0]" : "border-ink/10 text-ink/80 hover:bg-cream"}`}
          >
            <div className="font-mono">{x.id}</div>
            <div className="text-[11px]">{x.arrivalTime === null ? "à venir" : releaseLabel(x.release)}</div>
          </button>
        ))}
      </div>
      <TraceRecord sim={sim} b={b} />
    </div>
  );
}

function TraceRecord({ sim, b }: { sim: SimState; b: Batch }) {
  const p = b.pasteurization;
  const s2 = b.screening2;
  return (
    <div className="grid min-h-0 flex-1 grid-cols-4 gap-2 overflow-y-auto text-xs">
      <div className="rounded border border-ink/10 p-2">
        <div className="mb-1 font-semibold text-ink/68">1–2 · Origine & décision MilkScan AI</div>
        <KV k="Ferme" v={b.farm} />
        <KV k="Fournisseur" v={b.supplier} />
        <KV k="Arrivée" v={b.arrivalTime !== null ? clock(b.arrivalTime) : "—"} />
        <KV k="Volume" v={`${b.volumeInitial} L`} />
        <KV k="Décision MilkScan AI" v={b.milkscan ? b.milkscan.decision : "—"} tone={b.milkscan ? (b.milkscan.decision === "ACCEPTÉ" ? "ok" : "alarm") : undefined} />
        <KV k="Heure décision" v={b.milkscan ? clock(b.milkscan.time) : "—"} />
      </div>
      <div className="rounded border border-ink/10 p-2">
        <div className="mb-1 font-semibold text-ink/68">3–4 · Pasteurisation & refroidissement</div>
        <KV k="Profil requis" v={`${p.requiredTemp} °C / ${p.requiredHold} s`} />
        <KV k="T min (passage avant)" v={fmt(p.minForwardTemp, 1, "°C")} />
        <KV k="T max chambreur" v={fmt(p.maxTemp, 1, "°C")} />
        <KV k="Chambrage min" v={fmt(p.minHoldingTime, 1, "s")} />
        <KV k="Dérivations" v={p.diversions} />
        <KV k="Début / fin" v={`${p.startTime !== null ? clock(p.startTime) : "—"} / ${p.endTime !== null ? clock(p.endTime) : "—"}`} />
        <KV k="Statut" v={p.status} tone={p.status === "conforme" ? "ok" : undefined} />
        <KV k="T tank tampon (fin refroid.)" v={fmt(b.cooling.outletTemp, 1, "°C")} />
      </div>
      <div className="rounded border border-ink/10 p-2">
        <div className="mb-1 font-semibold text-ink/68">5–6 · Stockage & vérification</div>
        <KV k="Cuve" v={b.tankId ?? "—"} />
        <KV k="Remplissage" v={b.filling} />
        <KV k="T cuve" v={b.tankId ? fmt(sim.tanks[b.tankId].temp, 1, "°C") : "—"} />
        <KV k="pH / CE25 / T" v={s2 ? `${s2.ph.toFixed(2)} / ${s2.ec25.toFixed(2)} / ${s2.temp.toFixed(1)}` : "—"} />
        <KV k="Décision station 2" v={s2 ? DECISION_LABEL[s2.decision] : "—"} tone={s2?.decision === "CONFORME" ? "ok" : s2 ? "warn" : undefined} />
        {b.lab2 && <KV k="Labo" v={b.lab2} />}
        <div className="mt-1">
          <span className="text-ink/68">Étapes : </span>
          {b.stages.map((s, i) => (
            <span key={i} title={STAGES[i].name} className={`mr-0.5 inline-block h-2 w-4 rounded ${s === "done" ? "bg-emerald-500" : s === "active" ? "bg-[#1c1f23]" : s === "blocked" ? "bg-red-500" : s === "warning" ? "bg-[#5d636b]" : "bg-[#e2e5e8]"}`} />
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-col rounded border border-ink/10 p-2">
        <div className="mb-1 font-semibold text-ink/68">7 · Libération</div>
        <KV k="Statut" v={b.arrivalTime === null ? "à venir" : releaseLabel(b.release)} tone={b.arrivalTime === null ? undefined : releaseTone(b.release)} />
        <KV k="Heure" v={b.releaseTime !== null ? clock(b.releaseTime) : "—"} />
        <div className="mt-1 min-h-0 flex-1 overflow-y-auto font-mono text-[11px] text-ink/68">
          {b.log.map((l, i) => (
            <div key={i}>
              {clock(l.t)} {l.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
