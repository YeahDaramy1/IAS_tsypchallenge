"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppReveal } from "@/components/app/Reveal";
import { SectionHero } from "@/components/app/SectionHero";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// Même format que backend/api/src/twin/twin.types.ts (données simulées du jumeau numérique)
interface Sensor {
  id: string;
  label: string;
  zone: string;
  value: number;
  unit: string;
  alarmLow: number | null;
  alarmHigh: number | null;
  inAlarm: boolean;
}
interface Valve {
  id: string;
  name: string;
  kind: string;
  state: string;
  open: boolean;
  opening: number;
  mode: string;
}
interface Pump {
  id: string;
  name: string;
  running: boolean;
  speed: number;
  mode: string;
  powerKw: number;
  currentA: number;
}
interface Tank {
  id: string;
  name: string;
  kind: string;
  volume: number;
  capacity: number;
  levelPct: number;
  temp: number;
  batchId: string | null;
}
interface Batch {
  id: string;
  farm: string;
  volume: number;
  milkscan: string | null;
  pasteurization: string;
  diversions: number;
  tankId: string | null;
  verification: string | null;
  release: string;
  stages: string[];
}
interface Snapshot {
  sessionId: string;
  sentAt: string;
  simTime: number;
  clock: string;
  scenario: { id: number; name: string };
  production: {
    state: string;
    stage: number;
    stageName: string;
    message: string;
    progress: number;
    batchId: string;
  };
  line: string;
  cip: {
    active: boolean;
    phase: string | null;
    progress: number;
    temp: number;
    cond: number;
    cycles: number;
  };
  process: {
    feedFlow: number;
    holdTemp: number;
    requiredTemp: number;
    holdingTime: number;
    requiredHold: number;
    compliant: boolean;
    fdv: string;
    regenOut: number;
    bufferTemp: number;
  };
  sensors: Sensor[];
  valves: Valve[];
  pumps: Pump[];
  tanks: Tank[];
  batches: Batch[];
}
interface TwinEvent {
  id: number;
  t: number;
  clock: string;
  level: "info" | "ok" | "warn" | "alarm";
  text: string;
  equipmentId?: string;
}
interface HistoryPoint {
  sentAt: string;
  simTime: number;
  feedFlow: number;
  holdTemp: number;
  requiredTemp: number;
  regenOut: number;
  bufferTemp: number;
  hwTemp: number | null;
  cipTemp: number;
}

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
  const [api, setApi] = useState<"connexion…" | "connecté" | "injoignable">(
    "connexion…",
  );
  const [lastRx, setLastRx] = useState<number | null>(null);
  const session = useRef<string | null>(null);
  useEffect(() => {
    let es: EventSource | null = null;
    let stop = false;
    const load = async () => {
      try {
        const [st, hi, ev] = await Promise.all([
          fetch(`${API}/state`),
          fetch(`${API}/history?limit=600`),
          fetch(`${API}/events?limit=200`),
        ]);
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

/* ───────── Presentation: landing-page system (black, hairlines, Geist / Geist Mono, one blue accent, red = alarm) ───────── */

type Tone = "ok" | "warn" | "alarm" | "default";
const tone = (state: string): Tone =>
  /URGENCE|DÉRIVATION|REJET|REFUS|ARRÊTÉ/.test(state)
    ? "alarm"
    : /ATTENTE|PAUSE|NETTOYAGE/.test(state)
      ? "warn"
      : /MARCHE|LIBÉRÉ|CONFORME|ACCEPTÉ|OUVERTE|AVANT|RÉGULATION|propre/.test(
            state,
          )
        ? "ok"
        : "default";

/** Square status marker: blue = nominal, red = alarm, outlined = waiting, faint = idle. */
function Dot({ t, ping = false }: { t: Tone; ping?: boolean }) {
  const cls = {
    ok: "bg-[#2b3bff]",
    alarm: "bg-[#ff4d5e]",
    warn: "border border-white/60",
    default: "bg-white/20",
  }[t];
  return (
    <span
      aria-hidden
      className={`inline-block size-[6px] shrink-0 ${cls} ${ping && t !== "warn" ? "app-ping" : ""}`}
    />
  );
}

const valueTone = (t: Tone) =>
  t === "alarm" ? "text-[#ff6b78]" : "text-white";

function Label({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`font-mono text-[10px] uppercase tracking-[0.16em] text-white/45 ${className}`}
    >
      {children}
    </p>
  );
}

function Panel({
  title,
  meta,
  children,
  className = "",
  flush = false,
  delay = 0,
}: {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
  delay?: number;
}) {
  return (
    <AppReveal delay={delay} className={`min-w-0 ${className}`}>
      <section className="app-panel h-full min-w-0 overflow-hidden border border-white/[0.08] bg-[#0b0b0d]">
        <header className="flex items-baseline justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/60">
            {title}
          </h2>
          {meta != null && (
            <span className="font-mono text-[10px] tabular-nums text-white/35">
              {meta}
            </span>
          )}
        </header>
        <div className={flush ? "" : "p-4"}>{children}</div>
      </section>
    </AppReveal>
  );
}

/** Tweens a number to its new value (count-up on first render, smooth changes afterwards). */
function AnimatedNumber({
  value,
  format,
}: {
  value: number;
  format: (n: number) => string;
}) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 700);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => {
      from.current = value;
      cancelAnimationFrame(raf);
    };
  }, [value]);
  return <>{format(shown)}</>;
}

/** Tiny trend line of the last readings. */
function Spark({
  data,
  color = "#4453ff",
}: {
  data: number[];
  color?: string;
}) {
  if (data.length < 2) return <div className="h-7" />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data
    .map(
      (v, i) =>
        `${(i / (data.length - 1)) * 100},${26 - ((v - min) / span) * 22}`,
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      className="h-7 w-full"
      aria-hidden
    >
      <polyline
        points={`0,28 ${pts} 100,28`}
        fill={color}
        fillOpacity={0.08}
        stroke="none"
      />
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth={1.25}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Kpi({
  label,
  value,
  sub,
  t = "default",
  num,
  fmt,
  spark,
  i = 0,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  t?: Tone;
  num?: number;
  fmt?: (n: number) => string;
  spark?: number[];
  i?: number;
}) {
  return (
    <div
      className="app-rise group relative bg-[#0b0b0d] px-4 pb-3 pt-4 transition-colors duration-300 hover:bg-[#101013]"
      style={{ ["--i" as string]: i }}
    >
      <div className="flex items-center gap-2">
        <Dot t={t} ping={t === "ok" || t === "alarm"} />
        <Label className="truncate">{label}</Label>
      </div>
      <div
        key={value}
        className={`app-flash -mx-1 mt-3 truncate px-1 text-[24px] font-light leading-none tracking-[-0.025em] tabular-nums ${valueTone(t)}`}
      >
        {num !== undefined && fmt ? (
          <AnimatedNumber value={num} format={fmt} />
        ) : (
          value
        )}
      </div>
      {sub && (
        <div className="mt-2 truncate text-[12px] text-white/45">{sub}</div>
      )}
      <div className="mt-3 opacity-70 transition-opacity duration-300 group-hover:opacity-100">
        {spark ? (
          <Spark data={spark} color={t === "alarm" ? "#ff4d5e" : "#4453ff"} />
        ) : (
          <div className="h-7 border-b border-dashed border-white/[0.07]" />
        )}
      </div>
    </div>
  );
}

function Status({
  t,
  children,
  title,
  ping = false,
}: {
  t: Tone;
  children: ReactNode;
  title?: string;
  ping?: boolean;
}) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-2 border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/75"
    >
      <Dot t={t} ping={ping} />
      {children}
    </span>
  );
}

function StateTag({ value }: { value: string }) {
  const t = tone(value);
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] ${t === "alarm" ? "text-[#ff6b78]" : t === "ok" ? "text-white" : "text-white/55"}`}
    >
      <Dot t={t} />
      {value === "EN_ATTENTE" ? "EN ATTENTE" : value}
    </span>
  );
}

const th =
  "py-2.5 pr-4 font-mono text-[9.5px] font-normal uppercase tracking-[0.14em] text-white/35";
const td = "py-2 pr-4";
const idCls = "font-mono text-white";

const axis = {
  stroke: "rgba(255,255,255,0.35)",
  fontSize: 10,
  fontFamily: "var(--font-geist-mono)",
  tickLine: false,
  axisLine: { stroke: "rgba(255,255,255,0.12)" },
};
const tip = {
  contentStyle: {
    background: "#0b0b0d",
    border: "1px solid rgba(255,255,255,0.12)",
    borderRadius: 0,
    fontSize: 11,
    fontFamily: "var(--font-geist-mono)",
  },
  labelStyle: { color: "rgba(255,255,255,0.5)" },
  itemStyle: { padding: 0 },
};
const grid = "rgba(255,255,255,0.06)";

/** Chart legend as mono labels with line swatches (replaces recharts' default legend). */
function Legend2({
  items,
}: {
  items: { label: string; color: string; dashed?: boolean }[];
}) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5">
      {items.map((i) => (
        <span
          key={i.label}
          className="inline-flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/50"
        >
          <span
            className="inline-block h-0 w-4 border-t"
            style={{
              borderColor: i.color,
              borderStyle: i.dashed ? "dashed" : "solid",
            }}
          />
          {i.label}
        </span>
      ))}
    </div>
  );
}

interface Storage {
  persistence: string;
  connected: boolean;
  url: string | null;
  error: string | null;
  counts: Record<string, number> | null;
}
interface SessionRow {
  id: string;
  scenarioName: string | null;
  startedAt?: string;
  lastSeen?: string;
  lastState: string | null;
  measurements: number;
  events?: number;
  released?: number;
}
interface StoredBatch extends Batch {
  sessionId: string;
  scenarioName?: string;
  updatedAt?: string;
}

/** Données persistées (PostgreSQL) : rafraîchies toutes les 10 s. */
function useStored() {
  const [storage, setStorage] = useState<Storage | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [batches, setBatches] = useState<StoredBatch[]>([]);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const [a, b, c] = await Promise.all([
          fetch(`${API}/storage`),
          fetch(`${API}/sessions?limit=15`),
          fetch(`${API}/batches?limit=50`),
        ]);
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

const fmtDate = (v?: string) =>
  v
    ? new Date(v).toLocaleString("fr-FR", {
        dateStyle: "short",
        timeStyle: "medium",
      })
    : "—";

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
  const apiTone: Tone =
    api === "connecté" ? "ok" : api === "injoignable" ? "alarm" : "warn";
  const dbOk = storage?.persistence === "postgresql";
  const spark = (
    k: "feedFlow" | "holdTemp" | "regenOut" | "bufferTemp" | "cipTemp",
  ) => history.slice(-60).map((h) => Number(h[k]) || 0);
  const fmtVal = (s: Sensor) =>
    s.unit === "L/h"
      ? Math.round(s.value).toLocaleString("fr-FR")
      : s.value.toFixed(
          s.unit === "pH" || s.unit === "mS/cm" || s.unit === "bar" ? 2 : 1,
        );

  return (
    <div className="space-y-8 text-white">
      <SectionHero
        image="/landing/usine.jpg"
        eyebrow={
          <span className="inline-flex items-center gap-2">
            <Dot t={live ? "ok" : "default"} ping={live} />
            Tableau de bord · {live ? "en direct" : "temps réel"}
          </span>
        }
        title="Supervision de la ligne"
        aside={
          <Link
            href="/usine-3d"
            className="group inline-flex items-center gap-2 bg-[#2b3bff] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-white transition hover:bg-[#4453ff]"
          >
            Ouvrir le jumeau 3D{" "}
            <span className="transition-transform duration-300 group-hover:translate-x-1">
              →
            </span>
          </Link>
        }
      >
        <p>
          Données envoyées en direct par le jumeau numérique : production,
          pasteurisation, vannes, pompes, cuves et lots.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Status t={apiTone} ping={api === "connecté"}>
            API · {api}
          </Status>
          <Status t={live ? "ok" : snap ? "warn" : "default"} ping={live}>
            Machine ·{" "}
            {live ? "en direct" : snap ? "plus de données" : "aucune donnée"}
          </Status>
          <Status
            t={dbOk ? "ok" : "warn"}
            title={storage?.error ?? storage?.url ?? ""}
          >
            Stockage · {dbOk ? "PostgreSQL" : "mémoire"}
          </Status>
          {snap && <Status t="default">Heure simulée · {snap.clock}</Status>}
          <span className="inline-flex items-center border border-dashed border-white/25 bg-black/40 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/55">
            Données simulées
          </span>
        </div>
      </SectionHero>

      {!snap ? (
        <section className="border border-white/[0.08] bg-[#0b0b0d]">
          <header className="border-b border-white/[0.08] px-5 py-4">
            <h2 className="text-[18px] font-light tracking-[-0.02em]">
              Aucune donnée reçue pour l&apos;instant
            </h2>
          </header>
          <ol className="divide-y divide-white/[0.08]">
            {[
              <>
                Démarrer l&apos;API :{" "}
                <code className="font-mono text-[12px] text-white/80">
                  cd backend/api && npm run start:dev
                </code>{" "}
                (port 3001). État actuel :{" "}
                <span className="text-white">{api}</span>.
              </>,
              <>
                Ouvrir le{" "}
                <Link
                  href="/usine-3d"
                  className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-[#7f8cff]"
                >
                  jumeau 3D
                </Link>{" "}
                et vérifier que l&apos;indicateur « Système : connecté » est
                actif.
              </>,
              <>
                Lancer la production avec « MilkScan AI : lait ACCEPTÉ » : les
                données arrivent ici en direct.
              </>,
            ].map((step, i) => (
              <li
                key={i}
                className="flex gap-5 px-5 py-4 text-[14px] leading-relaxed text-white/65"
              >
                <span className="font-mono text-[11px] text-[#7f8cff]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-px border border-white/[0.08] bg-white/[0.08] sm:grid-cols-4 xl:grid-cols-8">
            <Kpi
              i={0}
              label="Production"
              value={snap.production.state}
              sub={snap.scenario.name}
              t={tone(snap.production.state)}
            />
            <Kpi
              i={1}
              label={`Étape ${snap.production.stage}/7`}
              value={snap.production.stageName}
              sub={`${Math.round(snap.production.progress * 100)} % · ${snap.production.batchId}`}
            />
            <Kpi
              i={2}
              label="Débit"
              value={`${Math.round(p!.feedFlow)} L/h`}
              num={p!.feedFlow}
              fmt={(n) => `${Math.round(n).toLocaleString("fr-FR")} L/h`}
              spark={spark("feedFlow")}
              sub={`Chambrage ${p!.holdingTime.toFixed(1)} / ${p!.requiredHold} s`}
              t={p!.feedFlow > 0 ? "ok" : "default"}
            />
            <Kpi
              i={3}
              label="Chambreur"
              value={`${p!.holdTemp.toFixed(1)} °C`}
              num={p!.holdTemp}
              fmt={(n) => `${n.toFixed(1)} °C`}
              spark={spark("holdTemp")}
              sub={`≥ ${p!.requiredTemp} °C · ${p!.compliant ? "conforme" : "non conforme"}`}
              t={p!.feedFlow > 0 ? (p!.compliant ? "ok" : "alarm") : "default"}
            />
            <Kpi
              i={4}
              label="Dérivation"
              value={p!.fdv}
              sub="FDV-301"
              t={p!.feedFlow > 0 ? tone(p!.fdv) : "default"}
            />
            <Kpi
              i={5}
              label="Régénération"
              value={`${p!.regenOut.toFixed(1)} °C`}
              num={p!.regenOut}
              fmt={(n) => `${n.toFixed(1)} °C`}
              spark={spark("regenOut")}
              sub="TT-306"
            />
            <Kpi
              i={6}
              label="Tank tampon"
              value={`${p!.bufferTemp.toFixed(1)} °C`}
              num={p!.bufferTemp}
              fmt={(n) => `${n.toFixed(1)} °C`}
              spark={spark("bufferTemp")}
              sub="TT-401"
            />
            <Kpi
              i={7}
              label="Ligne / NEP"
              value={
                snap.cip.active
                  ? `NEP ${Math.round(snap.cip.progress * 100)} %`
                  : snap.line
              }
              sub={
                snap.cip.active
                  ? snap.cip.phase
                  : `${snap.cip.cycles} cycle(s) NEP`
              }
              spark={snap.cip.active ? spark("cipTemp") : undefined}
              t={
                snap.cip.active
                  ? "warn"
                  : snap.line === "propre"
                    ? "ok"
                    : snap.line === "à nettoyer"
                      ? "alarm"
                      : "default"
              }
            />
          </div>

          <div
            key={snap.production.message}
            className={`app-enter flex flex-wrap items-center gap-x-6 gap-y-1 border-l-2 bg-[#0b0b0d] px-4 py-3 text-[13px] ${alarms.length ? "border-[#ff4d5e]" : "border-[#2b3bff]"}`}
          >
            <span className="text-white/80">{snap.production.message}</span>
            {alarms.length > 0 && (
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#ff6b78]">
                {alarms.length} capteur(s) en alarme ·{" "}
                {alarms.map((a) => a.id).join(", ")}
              </span>
            )}
          </div>

          <div className="grid gap-6 xl:grid-cols-12">
            {/* Charts */}
            <Panel
              title="Températures"
              delay={0}
              meta="°C"
              className="xl:col-span-8"
            >
              <Legend2
                items={[
                  { label: "Chambreur TT-303", color: "#ffffff" },
                  {
                    label: "Régénération TT-306",
                    color: "rgba(255,255,255,0.45)",
                  },
                  {
                    label: "Eau chaude TT-310",
                    color: "rgba(255,255,255,0.3)",
                    dashed: true,
                  },
                  { label: "Tank tampon TT-401", color: "#7f8cff" },
                  {
                    label: "Retour NEP TT-901",
                    color: "#2b3bff",
                    dashed: true,
                  },
                  { label: "Seuil HTST", color: "#ff4d5e", dashed: true },
                ]}
              />
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={history}
                    margin={{ top: 4, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid stroke={grid} vertical={false} />
                    <XAxis
                      dataKey="simTime"
                      {...axis}
                      tickFormatter={(v) => `${Math.round(v)}s`}
                    />
                    <YAxis {...axis} domain={[0, 90]} />
                    <Tooltip {...tip} />
                    <ReferenceLine
                      y={p!.requiredTemp}
                      stroke="#ff4d5e"
                      strokeDasharray="4 4"
                      strokeOpacity={0.8}
                    />
                    <Line
                      dataKey="holdTemp"
                      name="Chambreur TT-303"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      dataKey="regenOut"
                      name="Régénération TT-306"
                      stroke="rgba(255,255,255,0.45)"
                      strokeWidth={1.25}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      dataKey="hwTemp"
                      name="Eau chaude TT-310"
                      stroke="rgba(255,255,255,0.3)"
                      strokeDasharray="3 3"
                      strokeWidth={1.25}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      dataKey="bufferTemp"
                      name="Tank tampon TT-401"
                      stroke="#7f8cff"
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      dataKey="cipTemp"
                      name="Retour NEP TT-901"
                      stroke="#2b3bff"
                      strokeDasharray="3 3"
                      strokeWidth={1.25}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel
              title="Débit pasteurisateur"
              delay={120}
              meta="L/h · FT-301"
              className="xl:col-span-4"
            >
              <Legend2 items={[{ label: "Débit FT-301", color: "#4453ff" }]} />
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={history}
                    margin={{ top: 4, right: 8, left: -6, bottom: 0 }}
                  >
                    <CartesianGrid stroke={grid} vertical={false} />
                    <XAxis
                      dataKey="simTime"
                      {...axis}
                      tickFormatter={(v) => `${Math.round(v)}s`}
                    />
                    <YAxis {...axis} />
                    <Tooltip {...tip} />
                    <Line
                      type="stepAfter"
                      dataKey="feedFlow"
                      name="FT-301"
                      stroke="#4453ff"
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            {/* Valves */}
            <Panel
              title="Vannes"
              delay={0}
              meta={snap.valves.length}
              className="xl:col-span-7"
              flush
            >
              <div className="-mb-px -mr-px grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 [&>*]:border-b [&>*]:border-r [&>*]:border-white/[0.06]">
                {snap.valves.map((v) => {
                  const t: Tone = v.open
                    ? v.kind === "diversion" && v.state === "DÉRIVATION"
                      ? "alarm"
                      : "ok"
                    : "default";
                  return (
                    <div
                      key={`${v.id}-${v.state}`}
                      className="app-flash bg-[#0b0b0d] px-3 py-2.5 transition-colors duration-300 hover:bg-[#101013]"
                      title={v.name}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`${idCls} text-[12px]`}>{v.id}</span>
                        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-white/30">
                          {v.mode}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[11.5px] text-white/45">
                        {v.name}
                      </div>
                      <div
                        className={`mt-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] ${t === "alarm" ? "text-[#ff6b78]" : v.open ? "text-white" : "text-white/40"}`}
                      >
                        <Dot t={t} />
                        {v.state}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>

            {/* Pumps */}
            <Panel
              title="Pompes"
              delay={120}
              meta={snap.pumps.length}
              className="xl:col-span-5"
              flush
            >
              <div className="overflow-x-auto px-4">
                <table className="w-full whitespace-nowrap text-left text-[12.5px]">
                  <thead>
                    <tr>
                      {[
                        "Pompe",
                        "État",
                        "Vitesse",
                        "Puissance",
                        "Courant",
                        "Mode",
                      ].map((h) => (
                        <th key={h} className={th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {snap.pumps.map((x) => (
                      <tr
                        key={x.id}
                        className="border-t border-white/[0.06] transition-colors hover:bg-white/[0.03]"
                      >
                        <td className={td} title={x.name}>
                          <span className={idCls}>{x.id}</span>{" "}
                          <span className="text-white/45">{x.name}</span>
                        </td>
                        <td className={td}>
                          <StateTag value={x.running ? "MARCHE" : "ARRÊT"} />
                        </td>
                        <td
                          className={`${td} font-mono tabular-nums text-white/80`}
                        >
                          {x.speed} %
                        </td>
                        <td
                          className={`${td} font-mono tabular-nums text-white/80`}
                        >
                          {x.powerKw.toFixed(2)} kW
                        </td>
                        <td
                          className={`${td} font-mono tabular-nums text-white/80`}
                        >
                          {x.currentA.toFixed(1)} A
                        </td>
                        <td className={`${td} text-white/50`}>{x.mode}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            {/* Sensors */}
            <Panel
              title="Capteurs"
              delay={0}
              meta={snap.sensors.length}
              className="xl:col-span-8"
              flush
            >
              <div className="-mb-px -mr-px grid md:grid-cols-2 xl:grid-cols-3 [&>*]:border-b [&>*]:border-r [&>*]:border-white/[0.06]">
                {zones.map(([zone, list]) => (
                  <div key={zone} className="bg-[#0b0b0d] px-4 py-3">
                    <Label className="mb-2">{zone}</Label>
                    {list.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-baseline justify-between gap-3 border-t border-white/[0.05] py-1.5 text-[12px]"
                        title={s.label}
                      >
                        <span className="min-w-0 truncate">
                          <span className={idCls}>{s.id}</span>{" "}
                          <span className="text-white/40">{s.label}</span>
                        </span>
                        <span
                          className={`shrink-0 font-mono tabular-nums ${s.inAlarm ? "text-[#ff6b78]" : "text-white"}`}
                        >
                          {fmtVal(s)}{" "}
                          <span className="text-white/35">{s.unit}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </Panel>

            {/* Tanks */}
            <Panel
              title="Cuves"
              delay={120}
              meta={snap.tanks.length}
              className="xl:col-span-4"
            >
              <div className="space-y-4">
                {snap.tanks.map((t) => (
                  <div key={t.id} className="text-[12px]">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate">
                        <span className={idCls}>{t.id}</span>{" "}
                        <span className="text-white/40">{t.name}</span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-white/70">
                        {t.temp.toFixed(1)} °C
                        {t.batchId ? ` · ${t.batchId}` : ""}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="h-[3px] flex-1 bg-white/[0.08]">
                        <div
                          className={`h-full transition-[width] duration-1000 ease-out ${t.kind === "cip" || t.kind === "hotwater" ? "bg-white/40" : "bg-[#2b3bff]"}`}
                          style={{ width: `${Math.min(100, t.levelPct)}%` }}
                        />
                      </div>
                      <span className="w-20 text-right font-mono text-[10.5px] tabular-nums text-white/45">
                        {t.volume.toLocaleString("fr-FR")} L
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            {/* Batches */}
            <Panel
              title="Lots"
              delay={0}
              meta={snap.batches.length}
              className="xl:col-span-6"
              flush
            >
              <div className="overflow-x-auto px-4">
                <table className="w-full whitespace-nowrap text-left text-[12.5px]">
                  <thead>
                    <tr>
                      {[
                        "Lot",
                        "Ferme",
                        "Volume",
                        "MilkScan AI",
                        "Pasteurisation",
                        "Cuve",
                        "Vérification",
                        "Statut",
                      ].map((h) => (
                        <th key={h} className={th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {snap.batches.map((b) => (
                      <tr
                        key={b.id}
                        className="border-t border-white/[0.06] transition-colors hover:bg-white/[0.03]"
                      >
                        <td className={`${td} ${idCls}`}>{b.id}</td>
                        <td className={`${td} text-white/60`}>{b.farm}</td>
                        <td
                          className={`${td} font-mono tabular-nums text-white/80`}
                        >
                          {b.volume} L
                        </td>
                        <td className={`${td} text-white/70`}>
                          {b.milkscan ?? "—"}
                        </td>
                        <td className={`${td} text-white/70`}>
                          {b.pasteurization}
                          {b.diversions ? (
                            <span className="text-[#ff6b78]">
                              {" "}
                              · {b.diversions} dériv.
                            </span>
                          ) : (
                            ""
                          )}
                        </td>
                        <td className={`${td} font-mono text-white/70`}>
                          {b.tankId ?? "—"}
                        </td>
                        <td className={`${td} text-white/60`}>
                          {b.verification ?? "—"}
                        </td>
                        <td className={td}>
                          <StateTag value={b.release} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            {/* Events */}
            <Panel
              title="Événements reçus"
              delay={120}
              meta={events.length}
              className="xl:col-span-6"
              flush
            >
              <div className="max-h-72 overflow-y-auto px-4 py-1 font-mono text-[11.5px]">
                {[...events].reverse().map((e) => (
                  <div
                    key={e.id}
                    className="app-enter flex gap-3 border-t border-white/[0.05] py-1.5 first:border-t-0"
                  >
                    <span className="shrink-0 tabular-nums text-white/30">
                      {e.clock}
                    </span>
                    <span
                      className={`flex-1 ${e.level === "alarm" ? "text-[#ff6b78]" : e.level === "info" ? "text-white/55" : "text-white/85"}`}
                    >
                      {e.text}
                    </span>
                    {e.equipmentId && (
                      <span className="shrink-0 text-white/35">
                        {e.equipmentId}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </Panel>

            {/* Stored history */}
            <Panel
              title="Historique enregistré"
              delay={0}
              meta={dbOk ? "PostgreSQL" : "mémoire uniquement"}
              className="xl:col-span-12"
              flush
            >
              {storage?.counts && (
                <div className="-mr-px grid grid-cols-2 border-b border-white/[0.08] sm:grid-cols-3 lg:grid-cols-5 [&>*]:border-r [&>*]:border-white/[0.06]">
                  {Object.entries(storage.counts).map(([k, v]) => (
                    <div key={k} className="bg-[#0b0b0d] px-4 py-3">
                      <Label>{k}</Label>
                      <div className="mt-1.5 text-[18px] font-light tabular-nums">
                        {v.toLocaleString("fr-FR")}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!dbOk && (
                <p className="border-b border-white/[0.08] px-4 py-3 text-[12.5px] text-white/60">
                  PostgreSQL injoignable ({storage?.error ?? "API hors ligne"})
                  : l&apos;historique est perdu au redémarrage de l&apos;API.
                  Démarrer la base :{" "}
                  <code className="font-mono text-white/80">
                    docker compose up -d postgres
                  </code>
                </p>
              )}
              <div className="grid gap-px bg-white/[0.06] xl:grid-cols-2">
                <div className="overflow-x-auto bg-[#0b0b0d] px-4 pb-2 pt-4">
                  <Label>Sessions de production</Label>
                  <table className="mt-1 w-full whitespace-nowrap text-left text-[12.5px]">
                    <thead>
                      <tr>
                        {[
                          "Début",
                          "Dernier envoi",
                          "Scénario",
                          "Dernier état",
                          "Mesures",
                          "Évén.",
                          "Libérés",
                          "",
                        ].map((h) => (
                          <th key={h} className={th}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((x) => (
                        <tr
                          key={x.id}
                          className={`border-t border-white/[0.06] ${x.id === snap.sessionId ? "bg-[#2b3bff]/[0.08]" : ""}`}
                        >
                          <td
                            className={`${td} font-mono tabular-nums text-white/70`}
                          >
                            {fmtDate(x.startedAt)}
                          </td>
                          <td
                            className={`${td} font-mono tabular-nums text-white/70`}
                          >
                            {fmtDate(x.lastSeen)}
                          </td>
                          <td className={`${td} text-white/70`}>
                            {x.scenarioName ?? "—"}
                          </td>
                          <td className={`${td} text-white/60`}>
                            {x.lastState ?? "—"}
                          </td>
                          <td className={`${td} font-mono tabular-nums`}>
                            {x.measurements}
                          </td>
                          <td className={`${td} font-mono tabular-nums`}>
                            {x.events ?? "—"}
                          </td>
                          <td className={`${td} font-mono tabular-nums`}>
                            {x.released ?? "—"}
                          </td>
                          <td className={td}>
                            <a
                              className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/60 underline decoration-white/20 underline-offset-4 hover:text-white hover:decoration-[#7f8cff]"
                              href={`${API}/export.csv?session=${encodeURIComponent(x.id)}`}
                            >
                              CSV
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="overflow-x-auto bg-[#0b0b0d] px-4 pb-2 pt-4">
                  <Label>Traçabilité des lots · toutes sessions</Label>
                  <table className="mt-1 w-full whitespace-nowrap text-left text-[12.5px]">
                    <thead>
                      <tr>
                        {[
                          "Mise à jour",
                          "Lot",
                          "Ferme",
                          "MilkScan AI",
                          "Pasteurisation",
                          "Cuve",
                          "Vérif.",
                          "Statut",
                        ].map((h) => (
                          <th key={h} className={th}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {batches.map((b) => (
                        <tr
                          key={`${b.sessionId}-${b.id}`}
                          className="border-t border-white/[0.06] transition-colors hover:bg-white/[0.03]"
                        >
                          <td
                            className={`${td} font-mono tabular-nums text-white/70`}
                          >
                            {fmtDate(b.updatedAt)}
                          </td>
                          <td className={`${td} ${idCls}`}>{b.id}</td>
                          <td className={`${td} text-white/60`}>{b.farm}</td>
                          <td className={`${td} text-white/70`}>
                            {b.milkscan ?? "—"}
                          </td>
                          <td className={`${td} text-white/70`}>
                            {b.pasteurization}
                            {b.diversions ? (
                              <span className="text-[#ff6b78]">
                                {" "}
                                · {b.diversions} dériv.
                              </span>
                            ) : (
                              ""
                            )}
                          </td>
                          <td className={`${td} font-mono text-white/70`}>
                            {b.tankId ?? "—"}
                          </td>
                          <td className={`${td} text-white/60`}>
                            {b.verification ?? "—"}
                          </td>
                          <td className={td}>
                            <StateTag value={b.release} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Panel>
          </div>

          <p className="border-t border-white/[0.08] pt-5 text-[12px] leading-relaxed text-white/40">
            Données simulées par le jumeau numérique pédagogique (ni automate
            certifié, ni pasteurisateur homologué). Les capteurs
            n&apos;établissent pas la sécurité microbiologique du lait, qui
            relève des analyses de laboratoire.
          </p>
        </>
      )}
    </div>
  );
}
