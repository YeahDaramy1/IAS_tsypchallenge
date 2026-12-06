"use client";

import { create } from "zustand";
import { batchOf, log } from "./engine";
import { useSim } from "./store";
import { SIM_DEVICE_ID, SIM_RELAY, useLink } from "./telemetry";

/**
 * IoT command channel of the 3D simulation (diagram block 5, "Start command through API"):
 *
 *   API ──production_start──▶ twin ──"received"──▶ API      (command arrived)
 *                                   ──"started"───▶ API      (production really running)
 *                                   ──"failed"────▶ API      (could not start, with the reason)
 *
 * The twin authenticates as a "simulation" source. Each startEventId runs at most once:
 * executed ids are remembered, and a re-delivered command is only re-acknowledged.
 */
const DEVICE_ID = SIM_DEVICE_ID;
const DONE_KEY = "milkscan.iot.executedStarts";
const SEQ_KEY = "milkscan.iot.seq"; // { next, byMessage: { "<startEventId>.<status>": seq } }

/**
 * Idempotency is on (deviceId, seq): each acknowledgement gets a seq once and keeps it for every
 * retry (even after a page reload), so the API answers 409 instead of recording it twice.
 */
function seqFor(key: string): number {
  let st: { next: number; byMessage: Record<string, number> };
  try {
    st = JSON.parse(localStorage.getItem(SEQ_KEY) ?? "") as typeof st;
  } catch {
    st = { next: Date.now(), byMessage: {} };
  }
  if (!(key in st.byMessage)) st.byMessage[key] = st.next++;
  try {
    localStorage.setItem(SEQ_KEY, JSON.stringify(st));
  } catch {
    /* storage blocked: a fresh seq per call still never collides (time based) */
  }
  return st.byMessage[key];
}

interface StartCommand {
  type: "production_start";
  startEventId: string;
  sampleId: string;
  evaluationId: string;
  issuedAt: string;
}

type CmdState = "en attente" | "reçue" | "démarrée" | "échec";
interface IotLinkStore {
  status: "connexion…" | "connecté" | "hors ligne";
  last: { startEventId: string; sampleId: string; state: CmdState; detail?: string } | null;
}
export const useIotLink = create<IotLinkStore>(() => ({ status: "connexion…", last: null }));

function executed(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
function remember(id: string, outcome: string) {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify({ ...executed(), [id]: outcome }));
  } catch {
    /* storage blocked: the API's status machine still refuses a second start */
  }
}

/** Sends a simulation_status message; the messageId is deterministic so retries are duplicates. */
async function ack(cmd: StartCommand, status: "received" | "started" | "failed", detail?: string, lotId?: string) {
  const at = new Date().toISOString();
  const session = useLink.getState().session;
  const body = {
    schemaVersion: 2,
    source: "simulation_3d",
    deviceId: DEVICE_ID,
    seq: seqFor(`${cmd.startEventId}.${status}`),
    type: "simulation_status",
    assetTag: "TRK-101",
    eventTime: at,
    payload: { startEventId: cmd.startEventId, status, ...(session ? { simSessionId: session } : {}), ...(lotId ? { lotId } : {}), ...(detail ? { detail } : {}) },
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${SIM_RELAY}/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status < 500) return; // 201 delivered, 409 duplicate (delivered), 4xx flagged: no retry
    } catch {
      /* network: retry with the same messageId */
    }
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
}

/** Why the twin cannot start a production right now (null = it can). */
function blocker(): string | null {
  const s = useSim.getState().sim;
  const b = batchOf(s);
  if (s.emergency) return "arrêt d'urgence actif";
  if (s.cip.active) return "nettoyage NEP en cours";
  if (s.finished || !b) return "plus aucun lot à traiter dans le scénario";
  if (s.proc.stage !== 0) return `production déjà en cours (${b.id}, étape ${s.proc.stage + 1})`;
  if (b.milkscan) return `décision déjà prise pour ${b.id}`;
  return null;
}

async function handle(cmd: StartCommand) {
  const set = (state: CmdState, detail?: string) =>
    useIotLink.setState({ last: { startEventId: cmd.startEventId, sampleId: cmd.sampleId, state, detail } });

  const done = executed()[cmd.startEventId];
  if (done) {
    // Already executed once: acknowledge again, never start a second sequence.
    set(done === "started" ? "démarrée" : "échec", "commande déjà traitée");
    await ack(cmd, done === "started" ? "started" : "failed", done === "started" ? undefined : "commande déjà traitée (échec)");
    return;
  }

  set("reçue");
  await ack(cmd, "received");

  const why = blocker();
  if (why) {
    remember(cmd.startEventId, "failed");
    set("échec", why);
    await ack(cmd, "failed", why);
    return;
  }

  useSim.getState().milkscanDecision(true);
  // Confirm on the simulation state itself, not on having called the action.
  const s = useSim.getState().sim;
  const b = batchOf(s);
  if (b?.milkscan?.decision === "ACCEPTÉ" && s.running) {
    remember(cmd.startEventId, "started");
    set("démarrée");
    await ack(cmd, "started", `${b.id} accepté (échantillon ${cmd.sampleId})`, b.id);
  } else {
    remember(cmd.startEventId, "failed");
    set("échec", "la simulation n'a pas démarré");
    await ack(cmd, "failed", "la simulation n'a pas démarré");
  }
}

interface ScenarioCommand {
  type: "scenario_start";
  commandId: string;
  scenarioId: number;
  reason: string;
  deviceId: string;
  issuedAt: string;
}

/**
 * First ESP32 "power on" → the platform sends scenario_start (scenario 6, heat-exchanger anomaly).
 * The twin loads the scenario, starts it and accepts the lot so it runs on its own up to the anomaly.
 * Each commandId runs once (remembered like production_start), even if the stream re-delivers it.
 */
function handleScenario(cmd: ScenarioCommand) {
  if (executed()[cmd.commandId]) return;
  remember(cmd.commandId, "started");
  const st = useSim.getState();
  st.setScenario(cmd.scenarioId);
  st.start();
  useSim.setState((x) => {
    const sim = structuredClone(x.sim);
    log(sim, "warn", `Démarrage automatique : ${cmd.reason}`);
    return { sim };
  });
  useSim.getState().milkscanDecision(true);
}

/** Opens the command stream; returns a cleanup function. */
export function startSimCommandListener(): () => void {
  let es: EventSource | null = null;
  let stopped = false;
  let retry: number | undefined;
  let queue = Promise.resolve();
  const connect = () => {
    if (stopped) return;
    es = new EventSource(`${SIM_RELAY}/commands`);
    es.onopen = () => useIotLink.setState({ status: "connecté" });
    es.onerror = () => {
      useIotLink.setState({ status: "hors ligne" });
      es?.close();
      retry = window.setTimeout(connect, 3000);
    };
    es.addEventListener("scenario_start", (m) => {
      const cmd = JSON.parse((m as MessageEvent).data) as ScenarioCommand;
      queue = queue.then(() => handleScenario(cmd)).catch(() => undefined);
    });
    es.addEventListener("production_start", (m) => {
      const cmd = JSON.parse((m as MessageEvent).data) as StartCommand;
      queue = queue.then(() => handle(cmd)).catch(() => undefined); // one command at a time
    });
  };
  connect();
  return () => {
    stopped = true;
    window.clearTimeout(retry);
    es?.close();
  };
}
