"use client";

import { Activity, Droplets, Factory, Gauge, Thermometer, Waypoints } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Même format que backend/api/src/twin/twin.types.ts (données simulées du jumeau numérique)
interface Sensor { id: string; label: string; zone: string; value: number; unit: string; alarmLow: number | null; alarmHigh: number | null; inAlarm: boolean }
interface Valve { id: string; name: string; kind: string; state: string; open: boolean; opening: number; mode: string }
interface Pump { id: string; name: string; running: boolean; speed: number; mode: string; powerKw: number; currentA: number }
interface Tank { id: string; name: string; kind: string; volume: number; capacity: number; levelPct: number; temp: number; batchId: string | null }
interface Batch { id: string; farm: string; volume: number; milkscan: string | null; pasteurization: string; diversions: number; tankId: string | null; verification: string | null; release: string; stages: string[] }
interface Snapshot {
  sessionId: string; sentAt: string; simTime: number; clock: string;
  scenario: { id: number; name: string };
  production: { state: string; stage: number; stageName: string; message: string; progress: number; batchId: string };
  line: string;
  cip: { active: boolean; phase: string | null; progress: number; temp: number; cond: number; cycles: number };
  process: { feedFlow: number; holdTemp: number; requiredTemp: number; holdingTime: number; requiredHold: number; compliant: boolean; fdv: string; regenOut: number; bufferTemp: number };
  sensors: Sensor[]; valves: Valve[]; pumps: Pump[]; tanks: Tank[]; batches: Batch[];
}
interface TwinEvent { id: number; t: number; clock: string; level: "info" | "ok" | "warn" | "alarm"; text: string; equipmentId?: string }
interface HistoryPoint { sentAt: string; simTime: number; feedFlow: number; holdTemp: number; requiredTemp: number; regenOut: number; bufferTemp: number; hwTemp: number | null; cipTemp: number }

const API = `${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "")}/api/v1/twin`;

const toPoint = (s: Snapshot): HistoryPoint => ({
  sentAt: s.sentAt,
  simTime: s.simTime,
  feedFlow: s.process.feedFlow,
  holdTemp: s.process.holdTemp,
  requiredTemp: s.process.requiredTemp,
  regenOut: s.process.regenOut,
  bufferTemp: s.process.bufferTemp,
  hwTemp: s.sensors.find((x) => x.id === "TT-310")?.value ?? null,
  cipTemp: s.cip.temp,
});

function useTwinFeed() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [events, setEvents] = useState<TwinEvent[]>([]);
  const [api, setApi] = useState<"connexion…" | "connecté" | "injoignable">("connexion…");
  const [lastRx, setLastRx] = useState<number | null>(null);
  const session = useRef<string | null>(null);
  useEffect(() => {
    let es: EventSource | null = null;
    let stop = false;
    const load = async () => {
      try {
        const [st, hi, ev] = await Promise.all([fetch(`${API}/state`), fetch(`${API}/history?limit=600`), fetch(`${API}/events?limit=200`)]);
        const state = await st.json();
        if (stop) return;
        setApi("connecté");
        if (state.snapshot) {
          setSnap(state.snapshot);
          session.current = state.snapshot.sessionId;
          setLastRx(state.receivedAt ? Date.parse(state.receivedAt) : null);
        }
        setHistory(await hi.json());
        setEvents(await ev.json());
      } catch {
        if (!stop) setApi("injoignable");
      }
    };
    const connect = () => {
      es = new EventSource(`${API}/stream`);
      es.onopen = () => setApi("connecté");
      es.onerror = () => setApi("injoignable");
      es.addEventListener("snapshot", (m) => {
        const s = JSON.parse((m as MessageEvent).data) as Snapshot;
        if (session.current && session.current !== s.sessionId) {
          setHistory([]);
          setEvents([]);
        }
        session.current = s.sessionId;
        setSnap(s);
        setLastRx(Date.now());
        setHistory((h) => [...h.slice(-599), toPoint(s)]);
      });
      es.addEventListener("events", (m) => {
        const ev = JSON.parse((m as MessageEvent).data) as TwinEvent[];
        setEvents((e) => [...e, ...ev].slice(-300));
      });
      es.addEventListener("reset", () => {
        setHistory([]);
        setEvents([]);
      });
    };
    void load();
    connect();
    return () => {
      stop = true;
      es?.close();
    };
  }, []);
  return { snap, history, events, api, lastRx };
}

const tone = (state: string) =>
  /URGENCE|DÉRIVATION|REJET|REFUS|ARRÊTÉ/.test(state) ? "alarm" : /ATTENTE|PAUSE|NETTOYAGE/.test(state) ? "warn" : /MARCHE|LIBÉRÉ|CONFORME|ACCEPTÉ|OUVERTE|AVANT|RÉGULATION|propre/.test(state) ? "ok" : "default";
const TONE: Record<string, string> = {
  ok: "border-emerald-500/50 bg-emerald-500/10 text-emerald-200",
  warn: "border-amber-500/50 bg-amber-500/10 text-amber-200",
  alarm: "border-red-500/60 bg-red-500/15 text-red-200",
  default: "border-slate-700 bg-slate-900 text-slate-300",
};

function Card({ title, icon, children, className = "" }: { title: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-lg border border-slate-800 bg-slate-900/60 p-3 ${className}`}>
      <h2 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function Kpi({ label, value, sub, t = "default" }: { label: string; value: ReactNode; sub?: ReactNode; t?: string }) {
  return (
    <div className={`rounded-lg border p-3 ${TONE[t]}`}>
      <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">{label}</div>
      <div className="mt-0.5 text-lg font-black leading-tight">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] opacity-80">{sub}</div>}
    </div>
  );
}

const axis = { stroke: "#64748b", fontSize: 10 };
const tip = { contentStyle: { background: "#0f172a", border: "1px solid #334155", fontSize: 11 }, labelStyle: { color: "#94a3b8" } };

interface Storage { persistence: string; connected: boolean; url: string | null; error: string | null; counts: Record<string, number> | null }
interface SessionRow { id: string; scenarioName: string | null; startedAt?: string; lastSeen?: string; lastState: string | null; measurements: number; events?: number; released?: number }
interface StoredBatch extends Batch { sessionId: string; scenarioName?: string; updatedAt?: string }

/** Données persistées (PostgreSQL) : rafraîchies toutes les 10 s. */
function useStored() {
  const [storage, setStorage] = useState<Storage | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [batches, setBatches] = useState<StoredBatch[]>([]);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const [a, b, c] = await Promise.all([fetch(`${API}/storage`), fetch(`${API}/sessions?limit=15`), fetch(`${API}/batches?limit=50`)]);
        if (stop) return;
        setStorage(await a.json());
        setSessions(await b.json());
        setBatches(await c.json());
      } catch {
        if (!stop) setStorage(null);
      }
    };
    void load();
    const h = window.setInterval(load, 10000);
    return () => {
      stop = true;
      window.clearInterval(h);
    };
  }, []);
  return { storage, sessions, batches };
}

const fmtDate = (v?: string) => (v ? new Date(v).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" }) : "—");

export default function Dashboard() {
  const { snap, history, events, api, lastRx } = useTwinFeed();
  const { storage, sessions, batches } = useStored();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const h = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(h);
  }, []);
  const live = lastRx !== null && now - lastRx < 5000;
  const zones = useMemo(() => {
    const m = new Map<string, Sensor[]>();
    snap?.sensors.forEach((s) => m.set(s.zone, [...(m.get(s.zone) ?? []), s]));
    return [...m.entries()];
  }, [snap]);
  const alarms = snap?.sensors.filter((s) => s.inAlarm) ?? [];
  const p = snap?.process;
  return (
    <div className="min-h-screen bg-slate-950 font-sans text-slate-100">
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-950/95 px-4 py-2.5 backdrop-blur">
        <Factory className="h-5 w-5 text-sky-300" />
        <h1 className="text-sm font-black tracking-wide text-sky-200">MilkScan AI — Tableau de bord usine</h1>
        <span className="text-xs text-slate-400">Supervision temps réel des données envoyées par le jumeau numérique</span>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-[11px]">
          <span className={`rounded border px-2 py-0.5 font-semibold ${api === "connecté" ? TONE.ok : api === "injoignable" ? TONE.alarm : TONE.warn}`}>API : {api}</span>
          <span className={`rounded border px-2 py-0.5 font-semibold ${live ? TONE.ok : TONE.warn}`}>
            Machine : {live ? "données en direct" : snap ? "plus de données reçues" : "aucune donnée"}
          </span>
          {snap && <span className="font-mono text-slate-400">heure simulée {snap.clock}</span>}
          <span
            className={`rounded border px-2 py-0.5 font-semibold ${storage?.persistence === "postgresql" ? TONE.ok : TONE.warn}`}
            title={storage?.error ?? storage?.url ?? ""}
          >
            Stockage : {storage?.persistence === "postgresql" ? "PostgreSQL ✓" : "mémoire (non persistant)"}
          </span>
          <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-bold text-amber-300">DONNÉES SIMULÉES</span>
          <Link href="/usine-3d" className="rounded border border-sky-600 bg-sky-900/50 px-2 py-0.5 font-semibold text-sky-200 hover:bg-sky-800/60">
            Ouvrir le jumeau 3D ↗
          </Link>
        </div>
      </header>

      {!snap ? (
        <div className="mx-auto max-w-2xl p-8 text-sm text-slate-300">
          <p className="mb-3 text-base font-semibold text-slate-100">Aucune donnée reçue pour l&apos;instant.</p>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>
              Démarrer l&apos;API : <code className="rounded bg-slate-800 px-1">cd backend/api && npm run start:dev</code> (port 3001) — état actuel : <b>{api}</b>.
            </li>
            <li>
              Ouvrir le jumeau 3D (<Link href="/usine-3d" className="text-sky-300 underline">/usine-3d</Link>) : l&apos;indicateur « Système : connecté » doit être vert.
            </li>
            <li>Lancer la production avec le bouton « MilkScan AI : lait ACCEPTÉ » : les données arrivent ici en direct.</li>
          </ol>
        </div>
      ) : (
        <main className="grid gap-3 p-3 xl:grid-cols-12">
          {/* KPI */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:col-span-12 xl:grid-cols-8">
            <Kpi label="État de la production" value={snap.production.state} sub={`Scénario ${snap.scenario.name}`} t={tone(snap.production.state)} />
            <Kpi label={`Étape ${snap.production.stage}/7`} value={snap.production.stageName} sub={`${Math.round(snap.production.progress * 100)} % · ${snap.production.batchId}`} />
            <Kpi label="Débit pasteurisateur" value={`${p!.feedFlow.toLocaleString("fr-FR")} L/h`} sub={`Chambrage ${p!.holdingTime.toFixed(1)} s / ${p!.requiredHold} s`} t={p!.feedFlow > 0 ? "ok" : "default"} />
            <Kpi
              label="T sortie chambreur"
              value={`${p!.holdTemp.toFixed(1)} °C`}
              sub={`requise ≥ ${p!.requiredTemp} °C · ${p!.compliant ? "conforme" : "non conforme"}`}
              t={p!.feedFlow > 0 ? (p!.compliant ? "ok" : "alarm") : "default"}
            />
            <Kpi label="Vanne de dérivation" value={p!.fdv} sub="FDV-301" t={p!.feedFlow > 0 ? tone(p!.fdv) : "default"} />
            <Kpi label="Préchauffage régénération" value={`${p!.regenOut.toFixed(1)} °C`} sub="TT-306" />
            <Kpi label="Tank tampon" value={`${p!.bufferTemp.toFixed(1)} °C`} sub="TT-401" />
            <Kpi
              label="Ligne / NEP"
              value={snap.cip.active ? `NEP ${Math.round(snap.cip.progress * 100)} %` : snap.line.toUpperCase()}
              sub={snap.cip.active ? snap.cip.phase : `${snap.cip.cycles} cycle(s) NEP`}
              t={snap.cip.active ? "warn" : snap.line === "propre" ? "ok" : snap.line === "à nettoyer" ? "alarm" : "default"}
            />
          </div>
          <div className={`rounded border px-3 py-1.5 text-xs xl:col-span-12 ${TONE[tone(snap.production.state)]}`}>
            {snap.production.message}
            {alarms.length > 0 && <span className="ml-3 font-bold text-red-300">⚠ {alarms.length} capteur(s) en alarme : {alarms.map((a) => a.id).join(", ")}</span>}
          </div>

          {/* Graphiques */}
          <Card title="Températures (°C)" icon={<Thermometer className="h-3.5 w-3.5" />} className="xl:col-span-8">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="#1e293b" />
                  <XAxis dataKey="simTime" {...axis} tickFormatter={(v) => `${Math.round(v)}s`} />
                  <YAxis {...axis} domain={[0, 90]} />
                  <Tooltip {...tip} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <ReferenceLine y={p!.requiredTemp} stroke="#ef4444" strokeDasharray="4 3" />
                  <Line dataKey="holdTemp" name="Sortie chambreur TT-303" stroke="#ff8a2a" dot={false} isAnimationActive={false} />
                  <Line dataKey="regenOut" name="Régénération TT-306" stroke="#ffd59a" dot={false} isAnimationActive={false} />
                  <Line dataKey="hwTemp" name="Eau chaude TT-310" stroke="#ff4d1a" strokeDasharray="3 2" dot={false} isAnimationActive={false} />
                  <Line dataKey="bufferTemp" name="Tank tampon TT-401" stroke="#7dd3fc" dot={false} isAnimationActive={false} />
                  <Line dataKey="cipTemp" name="Retour NEP TT-901" stroke="#b26bff" dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Débit pasteurisateur (L/h)" icon={<Activity className="h-3.5 w-3.5" />} className="xl:col-span-4">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#1e293b" />
                  <XAxis dataKey="simTime" {...axis} tickFormatter={(v) => `${Math.round(v)}s`} />
                  <YAxis {...axis} />
                  <Tooltip {...tip} />
                  <Line type="stepAfter" dataKey="feedFlow" name="FT-301" stroke="#38bdf8" dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Vannes */}
          <Card title={`Vannes (${snap.valves.length})`} icon={<Waypoints className="h-3.5 w-3.5" />} className="xl:col-span-7">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
              {snap.valves.map((v) => (
                <div key={v.id} className={`rounded border px-2 py-1 ${TONE[v.open ? (v.kind === "diversion" && v.state === "DÉRIVATION" ? "alarm" : "ok") : "default"]}`} title={v.name}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-bold">{v.id}</span>
                    <span className="text-[9px] opacity-70">{v.mode}</span>
                  </div>
                  <div className="truncate text-[10px] opacity-80">{v.name}</div>
                  <div className="text-[11px] font-bold">{v.state}</div>
                </div>
              ))}
            </div>
          </Card>

          {/* Pompes */}
          <Card title={`Pompes (${snap.pumps.length})`} icon={<Gauge className="h-3.5 w-3.5" />} className="xl:col-span-5">
            <table className="w-full text-left text-[11px]">
              <thead className="text-slate-400">
                <tr>
                  {["Pompe", "État", "Vitesse", "Puissance", "Courant", "Mode"].map((h) => (
                    <th key={h} className="py-1 pr-2 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {snap.pumps.map((x) => (
                  <tr key={x.id} className="border-t border-slate-800">
                    <td className="py-1 pr-2" title={x.name}>
                      <span className="font-mono text-sky-200">{x.id}</span> <span className="text-slate-400">{x.name}</span>
                    </td>
                    <td className="py-1 pr-2">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${x.running ? TONE.ok : TONE.default}`}>{x.running ? "MARCHE" : "ARRÊT"}</span>
                    </td>
                    <td className="py-1 pr-2 font-mono">{x.speed} %</td>
                    <td className="py-1 pr-2 font-mono">{x.powerKw.toFixed(2)} kW</td>
                    <td className="py-1 pr-2 font-mono">{x.currentA.toFixed(1)} A</td>
                    <td className="py-1 pr-2">{x.mode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Capteurs par zone */}
          <Card title={`Capteurs (${snap.sensors.length})`} icon={<Thermometer className="h-3.5 w-3.5" />} className="xl:col-span-8">
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {zones.map(([zone, list]) => (
                <div key={zone} className="rounded border border-slate-800 bg-slate-950/50 p-2">
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{zone}</div>
                  {list.map((s) => (
                    <div key={s.id} className="flex items-baseline justify-between gap-2 border-t border-slate-900 py-0.5 text-[11px]" title={s.label}>
                      <span className="min-w-0 truncate">
                        <span className="font-mono text-sky-200">{s.id}</span> <span className="text-slate-400">{s.label}</span>
                      </span>
                      <span className={`shrink-0 font-mono ${s.inAlarm ? "font-bold text-red-300" : "text-slate-100"}`}>
                        {s.unit === "L/h" ? Math.round(s.value).toLocaleString("fr-FR") : s.value.toFixed(s.unit === "pH" || s.unit === "mS/cm" || s.unit === "bar" ? 2 : 1)} {s.unit}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </Card>

          {/* Cuves */}
          <Card title="Cuves" icon={<Droplets className="h-3.5 w-3.5" />} className="xl:col-span-4">
            <div className="space-y-1.5">
              {snap.tanks.map((t) => (
                <div key={t.id} className="text-[11px]">
                  <div className="flex justify-between">
                    <span>
                      <span className="font-mono text-sky-200">{t.id}</span> <span className="text-slate-400">{t.name}</span>
                    </span>
                    <span className="font-mono">
                      {t.volume.toLocaleString("fr-FR")} L · {t.temp.toFixed(1)} °C{t.batchId ? ` · ${t.batchId}` : ""}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded bg-slate-800">
                    <div className={`h-full ${t.kind === "cip" ? "bg-violet-500" : t.kind === "hotwater" ? "bg-orange-500" : "bg-sky-400"}`} style={{ width: `${Math.min(100, t.levelPct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Lots */}
          <Card title="Lots" className="xl:col-span-6">
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-left text-[11px]">
                <thead className="text-slate-400">
                  <tr>
                    {["Lot", "Ferme", "Volume", "MilkScan AI", "Pasteurisation", "Cuve", "Vérification", "Statut"].map((h) => (
                      <th key={h} className="py-1 pr-2 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {snap.batches.map((b) => (
                    <tr key={b.id} className="border-t border-slate-800">
                      <td className="py-1 pr-2 font-mono text-sky-200">{b.id}</td>
                      <td className="py-1 pr-2 text-slate-300">{b.farm}</td>
                      <td className="py-1 pr-2 font-mono">{b.volume} L</td>
                      <td className="py-1 pr-2">{b.milkscan ?? "—"}</td>
                      <td className="py-1 pr-2">
                        {b.pasteurization}
                        {b.diversions ? ` (${b.diversions} dériv.)` : ""}
                      </td>
                      <td className="py-1 pr-2 font-mono">{b.tankId ?? "—"}</td>
                      <td className="py-1 pr-2">{b.verification ?? "—"}</td>
                      <td className="py-1 pr-2">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${TONE[tone(b.release)]}`}>{b.release === "EN_ATTENTE" ? "EN ATTENTE" : b.release}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Événements */}
          <Card title={`Événements reçus (${events.length})`} className="xl:col-span-6">
            <div className="max-h-64 overflow-y-auto font-mono text-[11px]">
              {[...events].reverse().map((e) => (
                <div key={e.id} className={`flex gap-2 border-t border-slate-900 py-0.5 ${e.level === "alarm" ? "text-red-300" : e.level === "warn" ? "text-amber-300" : e.level === "ok" ? "text-emerald-300" : "text-slate-300"}`}>
                  <span className="text-slate-500">{e.clock}</span>
                  <span className="flex-1">{e.text}</span>
                  {e.equipmentId && <span className="text-sky-400">{e.equipmentId}</span>}
                </div>
              ))}
            </div>
          </Card>
          {/* Historique persistant */}
          <Card title={`Historique enregistré — ${storage?.persistence === "postgresql" ? "PostgreSQL" : "mémoire uniquement"}`} className="xl:col-span-12">
            {storage?.counts && (
              <div className="mb-2 flex flex-wrap gap-3 text-[11px] text-slate-400">
                {Object.entries(storage.counts).map(([k, v]) => (
                  <span key={k}>
                    {k} : <b className="font-mono text-slate-200">{v.toLocaleString("fr-FR")}</b>
                  </span>
                ))}
              </div>
            )}
            {storage?.persistence !== "postgresql" && (
              <p className="mb-2 text-[11px] text-amber-300">
                PostgreSQL injoignable ({storage?.error ?? "API hors ligne"}) : l&apos;historique est perdu au redémarrage de l&apos;API. Démarrer la base :{" "}
                <code className="rounded bg-slate-800 px-1">docker compose up -d postgres</code>
              </p>
            )}
            <div className="grid gap-3 xl:grid-cols-2">
              <div className="overflow-x-auto">
                <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Sessions de production</div>
                <table className="w-full whitespace-nowrap text-left text-[11px]">
                  <thead className="text-slate-400">
                    <tr>
                      {["Début", "Dernier envoi", "Scénario", "Dernier état", "Mesures", "Événements", "Lots libérés", ""].map((h) => (
                        <th key={h} className="py-1 pr-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((x) => (
                      <tr key={x.id} className={`border-t border-slate-800 ${x.id === snap.sessionId ? "bg-sky-950/40" : ""}`}>
                        <td className="py-1 pr-2 font-mono">{fmtDate(x.startedAt)}</td>
                        <td className="py-1 pr-2 font-mono">{fmtDate(x.lastSeen)}</td>
                        <td className="py-1 pr-2">{x.scenarioName ?? "—"}</td>
                        <td className="py-1 pr-2">{x.lastState ?? "—"}</td>
                        <td className="py-1 pr-2 font-mono">{x.measurements}</td>
                        <td className="py-1 pr-2 font-mono">{x.events ?? "—"}</td>
                        <td className="py-1 pr-2 font-mono">{x.released ?? "—"}</td>
                        <td className="py-1 pr-2">
                          <a className="text-sky-300 hover:underline" href={`${API}/export.csv?session=${encodeURIComponent(x.id)}`}>
                            CSV
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="overflow-x-auto">
                <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Traçabilité des lots (toutes sessions)</div>
                <table className="w-full whitespace-nowrap text-left text-[11px]">
                  <thead className="text-slate-400">
                    <tr>
                      {["Mise à jour", "Lot", "Ferme", "MilkScan AI", "Pasteurisation", "Cuve", "Vérification", "Statut"].map((h) => (
                        <th key={h} className="py-1 pr-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => (
                      <tr key={`${b.sessionId}-${b.id}`} className="border-t border-slate-800">
                        <td className="py-1 pr-2 font-mono">{fmtDate(b.updatedAt)}</td>
                        <td className="py-1 pr-2 font-mono text-sky-200">{b.id}</td>
                        <td className="py-1 pr-2 text-slate-300">{b.farm}</td>
                        <td className="py-1 pr-2">{b.milkscan ?? "—"}</td>
                        <td className="py-1 pr-2">
                          {b.pasteurization}
                          {b.diversions ? ` (${b.diversions} dériv.)` : ""}
                        </td>
                        <td className="py-1 pr-2 font-mono">{b.tankId ?? "—"}</td>
                        <td className="py-1 pr-2">{b.verification ?? "—"}</td>
                        <td className="py-1 pr-2">
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${TONE[tone(b.release)]}`}>{b.release === "EN_ATTENTE" ? "EN ATTENTE" : b.release}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
          <p className="text-[10px] text-amber-300/80 xl:col-span-12">
            Données simulées par le jumeau numérique pédagogique (ni automate certifié, ni pasteurisateur homologué). Les capteurs n&apos;établissent pas la sécurité microbiologique.
          </p>
        </main>
      )}
    </div>
  );
}
