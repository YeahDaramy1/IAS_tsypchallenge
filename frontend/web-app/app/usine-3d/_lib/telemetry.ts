"use client";

// Publication des données du jumeau numérique vers le système (API NestJS, backend/api).
// Toutes les valeurs envoyées sont SIMULÉES.
import { create } from "zustand";
import { CIP_PHASES, cipProgress } from "./engine";
import { SCENARIOS, STAGES, clock } from "./scenarios";
import type { SimState } from "./types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");
export const TWIN_ENDPOINT = `${API_URL}/api/v1/twin`;
/** The 3D simulation is a registered simulation_3d source: every write is authenticated (development defaults). */
/** Device id of the simulation (not a secret). Its key stays on the server: writes go through the /api/sim/* relay. */
export const SIM_DEVICE_ID = process.env.NEXT_PUBLIC_SIM_DEVICE_ID ?? "sim-3d";
export const SIM_RELAY = "/api/sim";

const ZONES: Record<string, string> = {
  "1": "Réception",
  "3": "Pasteurisation",
  "4": "Refroidissement",
  "5": "Stockage",
  "6": "MilkScan AI (vérification)",
  "9": "Nettoyage NEP",
};
export const zoneOf = (id: string) => ZONES[(id.match(/(\d)\d\d/) ?? [])[1] ?? ""] ?? "Autre";

const PUMP_KW: Record<string, number> = { "P-101": 5.5, "P-102": 4, "P-301": 7.5, "P-310": 2.2, "P-401": 3, "P-402": 4, "P-901": 5.5 };

export function productionState(s: SimState) {
  if (s.emergency) return "ARRÊT D'URGENCE";
  if (s.cip.active) return s.paused ? "NETTOYAGE (PAUSE)" : "NETTOYAGE";
  if (s.finished) return "TERMINÉ";
  if (!s.started) return "ARRÊT";
  if (s.paused) return "PAUSE";
  if (s.proc.stage === 0 && s.proc.sub === "decision") return "ATTENTE MILKSCAN AI";
  if (s.proc.status === "diverting") return "EN MARCHE — DÉRIVATION";
  if (s.proc.status === "hold") return "EN ATTENTE";
  if (s.proc.status === "blocked" || s.proc.status === "stalled") return "ARRÊTÉ (CONDITION)";
  return "EN MARCHE";
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function buildSnapshot(s: SimState, sessionId: string) {
  const b = s.batches[s.proc.batchIndex];
  const fdv = s.valves["FDV-301"];
  return {
    sessionId,
    sentAt: new Date().toISOString(),
    simTime: s.time,
    clock: clock(s.time),
    scenario: { id: s.scenarioId, name: SCENARIOS.find((x) => x.id === s.scenarioId)?.name ?? "" },
    production: {
      state: productionState(s),
      stage: s.proc.stage + 1,
      stageName: STAGES[Math.min(6, s.proc.stage)].name,
      message: s.proc.message,
      progress: r2(s.proc.progress),
      batchId: b?.id ?? "",
    },
    line: s.line,
    /** Anomalie de l'échangeur E-301 (scénario 6), affichée en alerte au tableau de bord */
    exchanger: s.exchanger === "active" ? "ANOMALIE" : "OK",
    cip: {
      active: s.cip.active,
      phase: s.cip.active ? CIP_PHASES[s.cip.phase].label : null,
      progress: r2(cipProgress(s)),
      temp: r2(s.cip.temp),
      cond: r2(s.cip.cond),
      cycles: s.cip.cycles,
    },
    process: {
      feedFlow: Math.round(s.phys.feedFlow),
      holdTemp: r2(s.phys.holdEndTemp),
      requiredTemp: s.rules.requiredTemp,
      holdingTime: r2(s.phys.holdingTime),
      requiredHold: s.rules.requiredHold,
      compliant: s.phys.compliant,
      fdv: fdv.moving > 0 ? "TRANSITION" : fdv.open ? "AVANT" : "DÉRIVATION",
      regenOut: r2(s.phys.regenOut),
      bufferTemp: r2(s.phys.coolerOut),
    },
    sensors: Object.values(s.sensors).map((x) => ({
      id: x.id,
      label: x.label,
      zone: zoneOf(x.id),
      value: r2(x.value),
      unit: x.unit,
      alarmLow: x.alarmLow,
      alarmHigh: x.alarmHigh,
      inAlarm: x.inAlarm,
    })),
    valves: Object.values(s.valves).map((v) => ({
      id: v.id,
      name: v.name,
      kind: v.kind,
      state:
        v.kind === "diversion"
          ? v.moving > 0
            ? "TRANSITION"
            : v.open
              ? "AVANT"
              : "DÉRIVATION"
          : v.kind === "control"
            ? v.open && v.opening > 0
              ? `RÉGULATION ${Math.round(v.opening)} %`
              : "FERMÉE"
            : v.open
              ? "OUVERTE"
              : "FERMÉE",
      open: v.open,
      opening: Math.round(v.opening),
      mode: v.mode === "auto" ? "AUTO" : "MANUEL",
    })),
    pumps: Object.values(s.pumps).map((p) => {
      const kw = p.running ? (PUMP_KW[p.id] ?? 3) * 0.85 * (p.speed / 100) ** 3 : 0;
      return {
        id: p.id,
        name: p.name,
        running: p.running,
        speed: p.speed,
        mode: p.mode === "auto" ? "AUTO" : "MANUEL",
        powerKw: r2(kw),
        currentA: r2((kw * 1000) / (1.732 * 400 * 0.85)),
      };
    }),
    tanks: Object.values(s.tanks).map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      volume: Math.round(t.volume),
      capacity: t.capacity,
      levelPct: r2((t.volume / t.capacity) * 100),
      temp: r2(t.temp),
      batchId: t.batchId,
    })),
    batches: s.batches.map((x) => ({
      id: x.id,
      farm: x.farm,
      volume: x.volumeInitial,
      milkscan: x.milkscan?.decision ?? null,
      pasteurization: x.pasteurization.status,
      diversions: x.pasteurization.diversions,
      exposedVolume: Math.round(x.pasteurization.exposedVolume),
      tankId: x.tankId,
      verification: x.lab2 ? `labo ${x.lab2}` : (x.screening2?.decision ?? null),
      release: x.arrivalTime === null ? "À VENIR" : x.release,
      stages: x.stages,
    })),
  };
}

// ───────────── État de la liaison avec le système ─────────────
export type LinkStatus = "désactivé" | "connexion…" | "connecté" | "hors ligne";
interface LinkStore {
  enabled: boolean;
  status: LinkStatus;
  lastSent: string | null;
  sent: number;
  error: string | null;
  /** Telemetry session id currently sent to the API (also returned in IoT start acknowledgements). */
  session: string | null;
  setEnabled: (v: boolean) => void;
}
export const useLink = create<LinkStore>((set) => ({
  enabled: true,
  status: "connexion…",
  lastSent: null,
  sent: 0,
  error: null,
  session: null,
  setEnabled: (v) => set({ enabled: v, status: v ? "connexion…" : "désactivé" }),
}));

/** Boucle d'envoi : état complet toutes les secondes, nouveaux événements dans les 0,5 s. */
export function startPublisher(getSim: () => SimState) {
  let session = newId();
  useLink.setState({ session });
  let lastTime = -1;
  let lastScenario = -1;
  let lastEventId = 0;
  let lastSend = 0;
  let retryAt = 0;
  let inFlight = false;
  const h = window.setInterval(async () => {
    const link = useLink.getState();
    if (!link.enabled || inFlight) return;
    const now = Date.now();
    if (now < retryAt) return;
    const s = getSim();
    if (s.time < lastTime || s.scenarioId !== lastScenario) {
      session = newId();
      useLink.setState({ session });
      lastEventId = 0;
    }
    lastTime = s.time;
    lastScenario = s.scenarioId;
    const fresh = s.events.filter((e) => e.id > lastEventId);
    // Machine à l'arrêt / terminée / en pause : battement toutes les 5 s (évite de remplir la base inutilement)
    const idle = !s.cip.active && (!s.started || s.finished || s.paused || s.emergency);
    if (!fresh.length && now - lastSend < (idle ? 5000 : 1000)) return;
    inFlight = true;
    try {
      const ctrl = new AbortController();
      const to = window.setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch(`${SIM_RELAY}/telemetry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot: buildSnapshot(s, session), events: fresh.map((e) => ({ ...e, clock: clock(e.t) })) }),
        signal: ctrl.signal,
      });
      window.clearTimeout(to);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (fresh.length) lastEventId = fresh[fresh.length - 1].id;
      lastSend = now;
      useLink.setState((x) => ({ status: "connecté", lastSent: new Date().toISOString(), sent: x.sent + 1, error: null }));
    } catch (e) {
      retryAt = Date.now() + 3000;
      useLink.setState({ status: "hors ligne", error: e instanceof Error ? e.message : String(e) });
    } finally {
      inFlight = false;
    }
  }, 500);
  return () => window.clearInterval(h);
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `s-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}
