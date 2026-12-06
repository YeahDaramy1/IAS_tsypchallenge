"use client";

import { batchReasons, sortBatches } from "@/lib/batchOutcome";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppReveal } from "@/components/app/Reveal";
import { PageTitle } from "@/components/app/SectionHero";
import { AlertPopup } from "./AlertPopup";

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
  exposedVolume?: number;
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
  // New alarms received live (not the history loaded at start): shown as a pop-up until acknowledged.
  const [alerts, setAlerts] = useState<TwinEvent[]>([]);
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
        const fresh = ev.filter((x) => x.level === "alarm");
        if (fresh.length) setAlerts((a) => [...a, ...fresh].slice(-20));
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
  const dismiss = (id: number) => setAlerts((a) => a.filter((x) => x.id !== id));
  const dismissAll = () => setAlerts([]);
  return { snap, history, events, api, lastRx, alerts, dismiss, dismissAll };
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
    ok: "bg-[#0369a1]",
    alarm: "bg-[#c4373d]",
    warn: "border border-ink/60",
    default: "bg-ink/10",
  }[t];
  return (
    <span
      aria-hidden
      className={`inline-block size-[6px] shrink-0 ${cls} ${ping && t !== "warn" ? "app-ping" : ""}`}
    />
  );
}

const valueTone = (t: Tone) =>
  t === "alarm" ? "text-[#b3262c]" : "text-ink";

function Label({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68 ${className}`}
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
      <section className="app-panel h-full min-w-0 overflow-hidden border border-ink/[0.11] bg-[#ffffff]">
        <header className="flex items-baseline justify-between gap-3 border-b border-ink/[0.11] px-4 py-3">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68">
            {title}
          </h2>
          {meta != null && (
            <span className="font-mono text-[11px] tabular-nums text-ink/55">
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
  color = "#075985",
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
      className="app-rise group relative bg-[#ffffff] px-4 pb-3 pt-4 transition-colors duration-300 hover:bg-[#e8eff8]"
      style={{ ["--i" as string]: i }}
    >
      <div className="flex items-center gap-2">
        <Dot t={t} ping={t === "ok" || t === "alarm"} />
        <Label className="truncate">{label}</Label>
      </div>
      <div
        key={value}
        className={`app-flash -mx-1 mt-3 truncate px-1 text-[19px] font-semibold leading-none tracking-[-0.015em] tabular-nums ${valueTone(t)}`}
      >
        {num !== undefined && fmt ? (
          <AnimatedNumber value={num} format={fmt} />
        ) : (
          value
        )}
      </div>
      {sub && (
        <div className="mt-2 truncate text-[12px] text-ink/68">{sub}</div>
      )}
      <div className="mt-3 opacity-70 transition-opacity duration-300 group-hover:opacity-100">
        {spark ? (
          <Spark data={spark} color={t === "alarm" ? "#c4373d" : "#075985"} />
        ) : (
          <div className="h-7 border-b border-dashed border-ink/[0.1]" />
        )}
      </div>
    </div>
  );
}


function StateTag({ value }: { value: string }) {
  const t = tone(value);
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em] ${t === "alarm" ? "text-[#b3262c]" : t === "ok" ? "text-ink" : "text-ink/68"}`}
    >
      <Dot t={t} />
      {value === "EN_ATTENTE" ? "EN ATTENTE" : value}
    </span>
  );
}

const th =
  "py-2.5 pr-4 font-mono text-[9.5px] font-normal uppercase tracking-[0.14em] text-ink/55";
const td = "py-2 pr-4";
const idCls = "font-mono text-ink";

/** Lots terminés, triés : affectés (rejetés / bloqués) puis bons (libérés). */
function SortedBatches({ batches }: { batches: Batch[] }) {
  const { good, affected, goodVolume, affectedVolume, pending } = sortBatches(batches);
  const column = (kind: "affected" | "good", list: Batch[], volume: number) => (
    <div className="min-w-0">
      <div
        className={`flex items-baseline justify-between gap-3 border-b-2 pb-2 ${kind === "affected" ? "border-[#c4373d]" : "border-[#0369a1]"}`}
      >
        <h3 className={`text-[14px] font-semibold ${kind === "affected" ? "text-[#b3262c]" : "text-[#0369a1]"}`}>
          {kind === "affected" ? "Lots affectés" : "Lots bons"}
        </h3>
        <span className="font-mono text-[11px] tabular-nums text-ink/55">
          {list.length} · {volume.toLocaleString("fr-FR")} L
        </span>
      </div>
      {list.length ? (
        <ul>
          {list.map((b) => (
            <li key={b.id} className="app-enter border-b border-ink/[0.08] py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-mono text-[13px] text-ink">{b.id}</span>
                <StateTag value={b.release} />
              </div>
              <p className="mt-0.5 text-[12.5px] text-ink/68">
                {b.farm} · <span className="font-mono tabular-nums">{b.volume.toLocaleString("fr-FR")} L</span>
              </p>
              <ul className="mt-1 space-y-0.5">
                {batchReasons(b).map((r) => (
                  <li key={r} className={`text-[12px] ${kind === "affected" ? "text-[#b3262c]" : "text-ink/60"}`}>
                    {r}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-3 text-[12.5px] text-ink/55">
          {kind === "affected" ? "Aucun lot affecté." : "Aucun lot libéré pour l’instant."}
        </p>
      )}
    </div>
  );
  return (
    <>
      <div className="grid gap-8 md:grid-cols-2">
        {column("affected", affected, affectedVolume)}
        {column("good", good, goodVolume)}
      </div>
      {pending > 0 && (
        <p className="mt-3 text-[12px] text-ink/55">
          {pending === 1 ? "1 lot encore en cours ou à venir." : `${pending} lots encore en cours ou à venir.`}
        </p>
      )}
    </>
  );
}

export default function Dashboard() {
  const { snap, history, api, alerts, dismiss, dismissAll } = useTwinFeed();
  const alarms = snap?.sensors.filter((s) => s.inAlarm) ?? [];
  const p = snap?.process;
  const spark = (
    k: "feedFlow" | "holdTemp" | "regenOut" | "bufferTemp" | "cipTemp",
  ) => history.slice(-60).map((h) => Number(h[k]) || 0);

  return (
    <div className="space-y-8 text-ink">
      <PageTitle>Supervision de la ligne</PageTitle>
      <AlertPopup alerts={alerts} onDismiss={dismiss} onDismissAll={dismissAll} />

      {!snap ? (
        <section className="border border-ink/[0.11] bg-[#ffffff]">
          <header className="border-b border-ink/[0.11] px-5 py-4">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
              Aucune donnée reçue pour l&apos;instant
            </h2>
          </header>
          <ol className="divide-y divide-white/[0.08]">
            {[
              <>
                Démarrer l&apos;API :{" "}
                <code className="font-mono text-[12px] text-ink/80">
                  cd backend/api && npm run start:dev
                </code>{" "}
                (port 3001). État actuel :{" "}
                <span className="text-ink">{api}</span>.
              </>,
              <>
                Ouvrir le{" "}
                <Link
                  href="/usine-3d"
                  className="text-ink underline decoration-white/30 underline-offset-4 hover:decoration-[#0369a1]"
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
                className="flex gap-5 px-5 py-4 text-[14px] leading-relaxed text-ink/80"
              >
                <span className="font-mono text-[11px] text-[#0369a1]">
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
          <div className="grid grid-cols-2 gap-px border border-ink/[0.11] bg-ink/[0.064] md:grid-cols-3 xl:grid-cols-6">
            <Kpi
              i={0}
              label="Production"
              value={snap.production.state}
              sub={`Étape ${snap.production.stage}/7 · ${snap.production.batchId}`}
              t={tone(snap.production.state)}
            />
            <Kpi
              i={1}
              label="Débit"
              value={`${Math.round(p!.feedFlow)} L/h`}
              num={p!.feedFlow}
              fmt={(n) => `${Math.round(n).toLocaleString("fr-FR")} L/h`}
              spark={spark("feedFlow")}
              sub={`Chambrage ${p!.holdingTime.toFixed(1)} / ${p!.requiredHold} s`}
              t={p!.feedFlow > 0 ? "ok" : "default"}
            />
            <Kpi
              i={2}
              label="Chambreur"
              value={`${p!.holdTemp.toFixed(1)} °C`}
              num={p!.holdTemp}
              fmt={(n) => `${n.toFixed(1)} °C`}
              spark={spark("holdTemp")}
              sub={`≥ ${p!.requiredTemp} °C · ${p!.compliant ? "conforme" : "non conforme"}`}
              t={p!.feedFlow > 0 ? (p!.compliant ? "ok" : "alarm") : "default"}
            />
            <Kpi
              i={3}
              label="Dérivation"
              value={p!.fdv}
              sub="FDV-301"
              t={p!.feedFlow > 0 ? tone(p!.fdv) : "default"}
            />
            <Kpi
              i={4}
              label="Tank tampon"
              value={`${p!.bufferTemp.toFixed(1)} °C`}
              num={p!.bufferTemp}
              fmt={(n) => `${n.toFixed(1)} °C`}
              spark={spark("bufferTemp")}
              sub="TT-401"
            />
            <Kpi
              i={5}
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
            className={`app-enter flex flex-wrap items-center gap-x-6 gap-y-1 border-l-2 bg-[#ffffff] px-4 py-3 text-[13px] ${alarms.length ? "border-[#c4373d]" : "border-[#0369a1]"}`}
          >
            <span className="text-ink/80">{snap.production.message}</span>
            {alarms.length > 0 && (
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#b3262c]">
                {alarms.length} capteur(s) en alarme ·{" "}
                {alarms.map((a) => a.id).join(", ")}
              </span>
            )}
          </div>

          <div className="grid gap-8 xl:grid-cols-12">
            {/* Batches */}
            <Panel
              title="Lots"
              delay={0}
              meta={snap.batches.length}
              className="xl:col-span-12"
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
                        className="border-t border-ink/[0.08] transition-colors hover:bg-ink/[0.024]"
                      >
                        <td className={`${td} ${idCls}`}>{b.id}</td>
                        <td className={`${td} text-ink/68`}>{b.farm}</td>
                        <td
                          className={`${td} font-mono tabular-nums text-ink/80`}
                        >
                          {b.volume} L
                        </td>
                        <td className={`${td} text-ink/80`}>
                          {b.milkscan ?? "—"}
                        </td>
                        <td className={`${td} text-ink/80`}>
                          {b.pasteurization}
                          {b.diversions ? (
                            <span className="text-[#b3262c]">
                              {" "}
                              · {b.diversions} dériv.
                            </span>
                          ) : (
                            ""
                          )}
                        </td>
                        <td className={`${td} font-mono text-ink/80`}>
                          {b.tankId ?? "—"}
                        </td>
                        <td className={`${td} text-ink/68`}>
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

            <Panel
              title="Lots triés en fin de traitement"
              delay={0.05}
              className="xl:col-span-12"
            >
              <SortedBatches batches={snap.batches} />
            </Panel>
          </div>

          <p className="border-t border-ink/[0.11] pt-5 text-[12px] leading-relaxed text-ink/55">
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
