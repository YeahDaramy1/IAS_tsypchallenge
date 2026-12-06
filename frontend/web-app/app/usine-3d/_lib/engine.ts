// Moteur de simulation déterministe (pas fixe de 0,1 s).
// La logique est séparée de la représentation 3D : les composants visuels ne font que lire cet état.
// SIMULATION PÉDAGOGIQUE — ne constitue ni un automate certifié, ni un pasteurisateur homologué,
// ni un système de sécurité.

import {
  DEFAULT_RULES,
  HOLDING_TUBE_VOLUME_L,
  NOMINAL_FEED_FLOW,
  RECEPTION_FLOW,
  VOLUME_TIME_COMPRESSION,
  fromEc25,
  holdingTimeFor,
  screenPost,
  DECISION_LABEL,
} from "./rules";
import { SCENARIOS, STAGES } from "./scenarios";
import type { Batch, Pump, RulesConfig, Sensor, SimEvent, SimState, Tank, Valve } from "./types";

export const DT = 0.1;
const COMP = VOLUME_TIME_COMPRESSION;

// ───────────────────────────── Initialisation ─────────────────────────────

function valve(id: string, name: string, kind: Valve["kind"] = "butterfly", open = false): Valve {
  return { id, name, kind, open, opening: open ? 100 : 0, mode: "auto", moving: 0 };
}
function pump(id: string, name: string): Pump {
  return { id, name, running: false, speed: 100, mode: "auto" };
}
function sensor(id: string, label: string, value: number, unit: string, alarmLow: number | null = null, alarmHigh: number | null = null): Sensor {
  return { id, label, value, unit, alarmLow, alarmHigh, inAlarm: false };
}
function tank(id: string, name: string, kind: Tank["kind"], capacity: number, inletValve: string | null, outletValve: string | null, volume = 0, temp = 4): Tank {
  return { id, name, kind, capacity, volume, temp, batchId: null, inletValve, outletValve, lastUpdate: null };
}

export const STORAGE_TANKS = ["T-501", "T-502", "T-503"] as const;

export function createInitialState(scenarioId: number, rules: RulesConfig = DEFAULT_RULES): SimState {
  const sc = SCENARIOS.find((x) => x.id === scenarioId) ?? SCENARIOS[0];
  const batches: Batch[] = sc.batches.map((b) => ({
    id: b.id,
    farm: b.farm,
    supplier: b.supplier,
    arrivalTime: null,
    volumeInitial: b.volume,
    volumeCurrent: b.volume,
    temperature: b.raw.temp,
    raw: b.raw,
    post: b.post,
    heatingFault: !!b.heatingFault,
    exchangerFault: !!b.exchangerFault,
    probe: null,
    targetTank: b.targetTank,
    tankId: null,
    filling: "en attente",
    milkscan: null,
    pasteurization: {
      status: "non commencée",
      requiredTemp: rules.requiredTemp,
      requiredHold: rules.requiredHold,
      minForwardTemp: null,
      maxTemp: null,
      minHoldingTime: null,
      diversions: 0,
      forwardVolume: 0,
      exposedVolume: 0,
      startTime: null,
      endTime: null,
    },
    cooling: { status: "en attente", outletTemp: null, time: null },
    screening2: null,
    lab2: null,
    release: "EN_ATTENTE",
    releaseTime: null,
    stages: ["pending", "pending", "pending", "pending", "pending", "pending", "pending"],
    log: [],
  }));

  const valves: Record<string, Valve> = {};
  [
    valve("V-101", "Vanne de dépotage"),
    valve("V-102", "Vanne d'entrée tank de réception"),
    valve("V-103", "Vanne de sortie tank de réception"),
    valve("V-203", "Vanne d'entrée pasteurisation"),
    valve("V-301", "Vanne d'entrée alimentation"),
    valve("FCV-301", "Vanne de régulation de débit", "control"),
    valve("TCV-310", "Vanne de régulation vapeur", "control"),
    valve("FDV-301", "Vanne de dérivation 3 voies", "diversion"),
    valve("V-305", "Vanne de sortie pasteurisateur"),
    valve("V-401", "Vanne de sortie tank tampon"),
    valve("V-511", "Vanne d'entrée T-501"),
    valve("V-512", "Vanne de sortie T-501"),
    valve("V-521", "Vanne d'entrée T-502"),
    valve("V-522", "Vanne de sortie T-502"),
    valve("V-531", "Vanne d'entrée T-503"),
    valve("V-532", "Vanne de sortie T-503"),
    valve("SV-601", "Vanne d'échantillonnage station 2", "sampling"),
  ].forEach((v) => (valves[v.id] = v));

  const pumps: Record<string, Pump> = {};
  [
    pump("P-101", "Pompe de réception"),
    pump("P-102", "Pompe de transfert"),
    pump("P-301", "Pompe d'alimentation pasteurisateur"),
    pump("P-310", "Pompe de circulation eau chaude"),
    pump("P-401", "Pompe eau glacée"),
    pump("P-402", "Pompe de transfert vers stockage"),
    pump("P-901", "Pompe d'aller NEP"),
  ].forEach((p) => (pumps[p.id] = p));

  const sensors: Record<string, Sensor> = {};
  [
    sensor("FT-101", "Débit réception", 0, "L/h"),
    sensor("LT-101", "Niveau tank de réception", 0, "%", null, 95),
    sensor("TT-101", "Température lait citerne", batches[0].raw.temp, "°C", null, 10),
    sensor("LT-301", "Niveau bac de lancement", 55, "%"),
    sensor("FT-301", "Débit alimentation", 0, "L/h", null, null),
    sensor("PI-301", "Pression lait cru (refoulement)", 0.2, "bar", null, 4.5),
    sensor("PI-302", "Pression lait pasteurisé (régénération)", 0.2, "bar", null, 5),
    sensor("PDT-301", "Différentiel pasteurisé − cru", 0, "bar"),
    sensor("TT-311", "Retour eau chaude", rules.hwSetpoint, "°C"),
    sensor("PT-315", "Pression vapeur après TCV-310", 0, "bar", null, 4),
    sensor("AT-305", "Conductivité sortie pasteurisateur", 0, "mS/cm"),
    sensor("TT-302", "Température entrée chambreur", 6, "°C"),
    sensor("TT-303", "Température sortie chambreur", 6, "°C", rules.requiredTemp, null),
    sensor("HT-301", "Temps de chambrage calculé", 0, "s", rules.requiredHold, null),
    sensor("TT-310", "Température eau chaude", rules.hwSetpoint, "°C", null, 95),
    sensor("TT-306", "Lait préchauffé (sortie régénération)", 4, "°C"),
    sensor("TT-304", "Lait pasteurisé après régénération", 20, "°C"),
    sensor("TT-305", "Sortie section refroidissement E-301", 20, "°C"),
    sensor("TT-401", "Température tank tampon TK-401", 4, "°C", null, rules.maxStorageTemp),
    sensor("LT-401", "Niveau tank tampon TK-401", 0, "%", null, 95),
    sensor("TT-901", "Température retour NEP", 20, "°C"),
    sensor("AT-901", "Conductivité NEP (concentration)", 0.3, "mS/cm"),
    sensor("FT-901", "Débit aller NEP", 0, "L/h"),
    sensor("TT-402", "Eau glacée (départ)", 2, "°C", null, 4),
    sensor("TT-403", "Eau glacée (retour)", 2, "°C"),
    sensor("LT-501", "Niveau T-501", 0, "%", null, 95),
    sensor("TT-501", "Température T-501", 4, "°C", null, rules.maxStorageTemp),
    sensor("LT-502", "Niveau T-502", 0, "%", null, 95),
    sensor("TT-502", "Température T-502", 4, "°C", null, rules.maxStorageTemp),
    sensor("LT-503", "Niveau T-503", 0, "%", null, 95),
    sensor("TT-503", "Température T-503", 4, "°C", null, rules.maxStorageTemp),
    sensor("AT-601", "pH (SEN0161)", 7.0, "pH"),
    sensor("AT-602", "Conductivité brute (DFR0300)", 0.05, "mS/cm"),
    sensor("AT-602C", "Conductivité normalisée 25 °C", 0.06, "mS/cm"),
    sensor("AT-603", "Turbidité (SEN0189)", 4.2, "V"),
    sensor("TT-601", "Température (DS18B20)", 20, "°C"),
  ].forEach((x) => (sensors[x.id] = x));

  const tanks: Record<string, Tank> = {};
  [
    tank("TK-101", "Tank de réception", "reception", 5000, "V-102", "V-103"),
    tank("TK-301", "Bac de lancement", "balance", 400, "V-203", "V-301", 220, 5),
    tank("TK-310", "Bâche d'expansion eau chaude", "hotwater", 300, null, null, 240, rules.hwSetpoint),
    tank("TK-401", "Tank tampon lait pasteurisé", "buffer", 5000, "V-305", "V-401"),
    tank("TK-901", "Cuve NEP eau", "cip", 2000, null, null, 1600, 20),
    tank("TK-902", "Cuve NEP soude", "cip", 2000, null, null, 1500, 75),
    tank("TK-903", "Cuve NEP acide", "cip", 2000, null, null, 1400, 65),
    tank("T-501", "Cuve de stockage T-501", "storage", 10000, "V-511", "V-512"),
    tank("T-502", "Cuve de stockage T-502", "storage", 10000, "V-521", "V-522"),
    tank("T-503", "Cuve de stockage T-503", "storage", 10000, "V-531", "V-532"),
  ].forEach((t) => (tanks[t.id] = t));

  batches[0].stages[0] = "active";

  const s: SimState = {
    scenarioId: sc.id,
    time: 0,
    running: false,
    started: false,
    paused: false,
    emergency: false,
    finished: false,
    rules: structuredClone(rules),
    batches,
    proc: { batchIndex: 0, stage: 0, phaseTime: 0, progress: 0, status: "idle", message: "Prêt — appuyez sur DÉMARRER", transferred: 0, sub: "" },
    valves,
    pumps,
    sensors,
    tanks,
    phys: {
      receptionFlow: 0,
      transferFlow: 0,
      feedFlow: 0,
      productHeatTemp: 6,
      holdStartTemp: 6,
      holdEndTemp: 6,
      holdingTime: 0,
      hwTemp: rules.hwSetpoint,
      regenOut: 4,
      pastRegenOut: 20,
      coolSectionOut: 20,
      coolerOut: 4,
      iceWater: 2,
      pressure: 0.2,
      compliant: false,
      compliantFor: 0,
      everForward: false,
      sampleLevel1: 0,
      sampleLevel2: 0,
      truckOffset: 1,
      gateOpen: 0,
      storageFlow: 0,
    },
    events: [],
    telemetry: [],
    eventSeq: 0,
    lastSample: -1,
    fault: "none",
    exchanger: "none",
    line: "propre",
    cip: { active: false, phase: 0, phaseTime: 0, temp: 20, cond: 0.3, cycles: 0, lastEnd: null },
  };
  log(s, "info", `Scénario chargé : ${sc.name}. Toutes les valeurs sont simulées.`);
  return s;
}

// ───────────────────────────── Utilitaires ─────────────────────────────

export function log(s: SimState, level: SimEvent["level"], text: string, equipmentId?: string) {
  s.eventSeq += 1;
  s.events.push({ id: s.eventSeq, t: s.time, level, text, equipmentId });
  if (s.events.length > 300) s.events.splice(0, s.events.length - 300);
  const b = s.batches[s.proc.batchIndex];
  if (b && level !== "info") b.log.push({ t: s.time, text });
}

export const batchOf = (s: SimState) => s.batches[s.proc.batchIndex];
const isOpen = (s: SimState, id: string) => s.valves[id].open && s.valves[id].moving <= 0;
const isOn = (s: SimState, id: string) => s.pumps[id].running;
const approach = (cur: number, target: number, tau: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-dt / tau));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const jitter = (t: number, seed: number, amp: number) => amp * Math.sin(t * 1.7 + seed) * Math.cos(t * 0.63 + seed * 2.1);

function setAuto(s: SimState, id: string, open: boolean) {
  const v = s.valves[id];
  if (v.mode !== "auto") return;
  if (v.kind === "diversion") {
    if (v.open !== open) {
      v.open = open;
      v.moving = 0.8;
    }
    return;
  }
  v.open = open;
  if (v.kind !== "control") v.opening = open ? 100 : 0;
}
function pumpAuto(s: SimState, id: string, on: boolean) {
  const p = s.pumps[id];
  if (p.mode === "auto") p.running = on;
}

function closedNames(s: SimState, valves: string[], pumps: string[]) {
  const issues: string[] = [];
  valves.forEach((v) => !s.valves[v].open && issues.push(`${v} fermée`));
  pumps.forEach((p) => !s.pumps[p].running && issues.push(`${p} à l'arrêt`));
  return issues;
}

function setStageStatus(s: SimState) {
  const b = batchOf(s);
  if (b && b.stages[s.proc.stage] === "pending") b.stages[s.proc.stage] = "active";
}

function advance(s: SimState, msg?: string) {
  const b = batchOf(s);
  if (b.stages[s.proc.stage] === "active") b.stages[s.proc.stage] = "done";
  s.proc.stage += 1;
  s.proc.phaseTime = 0;
  s.proc.sub = "";
  s.proc.transferred = 0;
  s.proc.progress = 0;
  s.proc.status = "normal";
  s.proc.message = msg ?? `Étape ${s.proc.stage + 1} : ${STAGES[s.proc.stage]?.name ?? ""}`;
  setStageStatus(s);
  if (STAGES[s.proc.stage]) log(s, "info", `${b.id} → ${STAGES[s.proc.stage].name}`);
}

function nextBatch(s: SimState) {
  if (s.proc.batchIndex + 1 < s.batches.length) {
    s.proc.batchIndex += 1;
    s.proc.stage = 0;
    s.proc.phaseTime = 0;
    s.proc.sub = "";
    s.proc.transferred = 0;
    s.proc.progress = 0;
    s.proc.status = "normal";
    s.proc.message = "Arrivée du camion suivant";
    s.phys.truckOffset = 1;
    s.phys.gateOpen = 0;
    s.phys.everForward = false;
    s.phys.compliantFor = 0;
    s.phys.sampleLevel1 = 0;
    s.phys.sampleLevel2 = 0;
    s.fault = "none";
    s.exchanger = "none";
    batchOf(s).stages[0] = "active";
    log(s, "info", `Lot suivant : ${batchOf(s).id}`);
  } else {
    s.finished = true;
    s.running = false;
    s.proc.status = "finished";
    s.proc.message = "Production terminée — consultez le tableau de bord et la traçabilité";
    log(s, "ok", "Fin de la production simulée.");
  }
}

// ───────────────────────────── Étapes ─────────────────────────────

/**
 * Étape 1 : arrivée du camion et décision MilkScan AI.
 * L'analyse est réalisée par l'application MilkScan AI (hors jumeau) ; l'opérateur reporte la décision
 * avec les boutons « lait ACCEPTÉ » / « lait refusé ». Aucun lait n'entre dans l'usine sans acceptation.
 */
function stageArrival(s: SimState, dt: number) {
  const b = batchOf(s);
  const p = s.proc;
  if (p.sub === "") {
    p.sub = "arrive";
    p.message = `Arrivée du camion-citerne (${b.id})`;
  }
  if (p.sub === "arrive") {
    p.phaseTime += dt;
    s.phys.truckOffset = clamp(1 - p.phaseTime / 3, 0, 1);
    if (p.phaseTime >= 3) {
      p.sub = "decision";
      b.arrivalTime = s.time;
      log(s, "info", `Camion à quai : ${b.id} — ${b.farm} — ${b.volumeInitial} L — en attente de la décision MilkScan AI`, "TRK-101");
    }
    return;
  }
  if (p.sub === "decision") {
    if (!b.milkscan) {
      p.status = "hold";
      p.message = "En attente de la décision MilkScan AI (bouton « MilkScan AI : lait ACCEPTÉ »)";
      return;
    }
    if (b.milkscan.decision === "ACCEPTÉ") {
      p.progress = 1;
      advance(s, "Lait accepté par MilkScan AI : dépotage vers le tank de réception");
      return;
    }
    p.sub = "leave";
    p.phaseTime = 0;
    b.stages[0] = "blocked";
    for (let i = 1; i < 7; i++) b.stages[i] = "blocked";
    b.release = "REJETÉ";
    b.releaseTime = s.time;
    b.filling = "non applicable";
    log(s, "alarm", `${b.id} REFUSÉ par MilkScan AI : le camion n'est pas dépoté et quitte le site`, "TRK-101");
  }
  if (p.sub === "leave") {
    p.status = "blocked";
    p.message = `${b.id} refusé : le camion repart sans dépotage`;
    p.phaseTime += dt;
    s.phys.truckOffset = clamp(p.phaseTime / 3, 0, 1);
    if (p.phaseTime >= 3) nextBatch(s);
  }
}

/** Enregistre la décision MilkScan AI pour le lot courant (bouton opérateur). */
export function decideMilkscan(s: SimState, accept: boolean): boolean {
  const b = batchOf(s);
  if (!b || b.milkscan || s.proc.stage !== 0 || s.cip.active || s.emergency || s.finished) return false;
  b.milkscan = { decision: accept ? "ACCEPTÉ" : "REFUSÉ", time: s.time };
  log(s, accept ? "ok" : "alarm", `Décision MilkScan AI pour ${b.id} : lait ${accept ? "ACCEPTÉ — lancement de la production" : "REFUSÉ"}`, "TRK-101");
  return true;
}

/** Étape 2 : dépotage du camion vers le tank de réception. */
function stageUnloading(s: SimState, dt: number) {
  const b = batchOf(s);
  const p = s.proc;
  if (p.sub === "") {
    p.sub = "pump";
    s.tanks["TK-101"].batchId = b.id;
    s.tanks["TK-101"].temp = b.raw.temp;
  }
  setAuto(s, "V-101", true);
  setAuto(s, "V-102", true);
  pumpAuto(s, "P-101", true);
  const issues = closedNames(s, ["V-101", "V-102"], ["P-101"]);
  if (issues.length) {
    s.phys.receptionFlow = 0;
    p.status = "stalled";
    p.message = `Transfert arrêté : ${issues.join(", ")}`;
    return;
  }
  p.status = "normal";
  p.message = "Dépotage en cours vers le tank de réception TK-101";
  s.phys.receptionFlow = (RECEPTION_FLOW * s.pumps["P-101"].speed) / 100;
  p.phaseTime += dt;
  const dv = (s.phys.receptionFlow / 3600) * COMP * dt;
  p.transferred = Math.min(b.volumeInitial, p.transferred + dv);
  s.tanks["TK-101"].volume = p.transferred;
  s.tanks["TK-101"].lastUpdate = s.time;
  p.progress = p.transferred / b.volumeInitial;
  if (p.transferred >= b.volumeInitial - 1e-6) {
    s.phys.receptionFlow = 0;
    setAuto(s, "V-101", false);
    setAuto(s, "V-102", false);
    pumpAuto(s, "P-101", false);
    setAuto(s, "V-203", true);
    if (s.line === "propre") s.line = "en production";
    log(s, "ok", `Dépotage terminé : ${b.volumeInitial} L dans TK-101`, "TK-101");
    advance(s, "Transfert vers le pasteurisateur");
  }
}

function stagePasteurization(s: SimState, dt: number) {
  const b = batchOf(s);
  const p = s.proc;
  const ph = s.phys;
  const R = s.rules;
  const rec = b.pasteurization;
  if (p.sub === "") {
    p.sub = "run";
    rec.status = "en cours";
    rec.startTime = s.time;
    rec.requiredTemp = R.requiredTemp;
    rec.requiredHold = R.requiredHold;
    ph.productHeatTemp = 6;
    ph.holdEndTemp = 6;
    ph.holdStartTemp = 6;
    ph.everForward = false;
    ph.compliantFor = 0;
    ph.regenOut = b.raw.temp;
    ph.pastRegenOut = 20;
    ph.coolSectionOut = 20;
    ph.coolerOut = 10;
    log(s, "info", `Pasteurisation démarrée — profil ${R.pasteurProfile} : ${R.requiredTemp} °C / ${R.requiredHold} s`, "E-301");
  }
  p.phaseTime += dt;
  ["V-103", "V-203", "V-301", "V-305"].forEach((v) => setAuto(s, v, true));
  ["P-102", "P-301", "P-310", "P-401"].forEach((x) => pumpAuto(s, x, true));
  const fcv = s.valves["FCV-301"];
  if (fcv.mode === "auto") {
    fcv.open = true;
    fcv.opening = clamp(55 + (s.pumps["P-301"].speed - 100) * 0.4, 10, 100);
  }

  // Défaut chauffage (scénario 3)
  if (b.heatingFault && s.fault === "none" && rec.forwardVolume >= 0.35 * b.volumeInitial) {
    s.fault = "active";
    log(s, "alarm", "Défaut d'alimentation vapeur : la température de l'eau chaude chute (simulé)", "E-310");
  }
  // Anomalie de l'échangeur E-301 (scénario 6) : encrassement des plaques et différentiel de pression inversé
  if (b.exchangerFault && s.exchanger === "none" && rec.forwardVolume >= 0.3 * b.volumeInitial) {
    s.exchanger = "active";
    log(
      s,
      "alarm",
      "ALERTE échangeur E-301 : encrassement des plaques et différentiel de pression inversé (PDT-301 < 0) — risque de contamination croisée. La ligne continue : arrêtez la production ou réparez l'échangeur",
      "E-301",
    );
  }
  const exFault = s.exchanger === "active";
  const hwTarget = s.pumps["P-310"].running ? (s.fault === "active" ? 71.5 : R.hwSetpoint) : 30;
  ph.hwTemp = approach(ph.hwTemp, hwTarget, s.fault === "active" ? 3 : 4, dt);

  const fdv = s.valves["FDV-301"];
  const forwardNow = fdv.open && fdv.moving <= 0;
  const upstreamOk = isOpen(s, "V-103") && isOpen(s, "V-203") && isOn(s, "P-102");
  const feedIssues = closedNames(s, ["V-301", "FCV-301", "V-305"], ["P-301"]);
  if (forwardNow && !upstreamOk) feedIssues.push(...closedNames(s, ["V-103", "V-203"], ["P-102"]));
  ph.feedFlow = feedIssues.length ? 0 : (NOMINAL_FEED_FLOW * s.pumps["P-301"].speed) / 100;
  ph.transferFlow = forwardNow && upstreamOk ? ph.feedFlow : 0;
  ph.pressure = ph.feedFlow > 0 ? 2.4 * (s.pumps["P-301"].speed / 100) ** 2 : 0.2;

  // Régulation (illustrative) de la vanne TCV-310
  const tcv = s.valves["TCV-310"];
  const targetProduct = R.requiredTemp + 1.5;
  if (tcv.mode === "auto") {
    // La charge de chauffe dépend du préchauffage en régénération : sans régénération, la vanne vapeur s'ouvre davantage.
    tcv.open = true;
    tcv.opening = clamp(15 + (targetProduct - ph.regenOut) * 1.0 + (targetProduct - ph.productHeatTemp) * 6, 5, 100);
  }
  const heatAvailable = s.pumps["P-310"].running && tcv.open && tcv.opening > 0;
  if (ph.feedFlow > 0) {
    // Plaques encrassées : moins de chaleur transmise au lait
    const maxReach = ph.hwTemp - 2 - (100 - tcv.opening) * 0.02;
    const tgt = heatAvailable ? Math.min(targetProduct, maxReach) : 10;
    ph.productHeatTemp = approach(ph.productHeatTemp, tgt, 1.5, dt);
  }
  ph.holdStartTemp = ph.productHeatTemp - 0.1;
  ph.holdEndTemp = approach(ph.holdEndTemp, ph.productHeatTemp - 0.35, 1.0, dt);
  ph.holdingTime = holdingTimeFor(ph.feedFlow);
  const reasons: string[] = [];
  if (ph.feedFlow <= 0) reasons.push("débit nul");
  if (ph.holdEndTemp < R.requiredTemp) reasons.push(`T chambreur ${ph.holdEndTemp.toFixed(2)} °C < ${R.requiredTemp} °C`);
  if (ph.feedFlow > 0 && ph.holdingTime < R.requiredHold) reasons.push(`temps de chambrage ${ph.holdingTime.toFixed(1)} s < ${R.requiredHold} s`);
  // Anomalie E-301 : pas de dérivation automatique, la ligne continue (décision de l'opérateur) ; le lait envoyé
  // en avant pendant l'anomalie est compté comme exposé et rend le lot affecté.
  ph.compliant = reasons.length === 0;
  ph.compliantFor = ph.compliant ? ph.compliantFor + dt : 0;

  // Vanne de dérivation : logique automatique + verrouillage de sécurité (interlock)
  if (fdv.mode === "auto") {
    const wantForward = fdv.open ? ph.compliant : ph.compliantFor >= 2;
    setAuto(s, "FDV-301", wantForward);
  } else if (fdv.open && !ph.compliant) {
    fdv.open = false;
    fdv.moving = 0.8;
    log(s, "alarm", "Interlock sécurité : dérivation forcée (mode manuel) — conditions non conformes", "FDV-301");
  }
  if (fdv.moving > 0) fdv.moving = Math.max(0, fdv.moving - dt);
  const forward = fdv.open && fdv.moving <= 0;
  if (forwardNow && !fdv.open && ph.everForward) {
    rec.diversions += 1;
    log(s, "alarm", `DÉRIVATION : ${reasons.join(", ")} → retour au bac de lancement`, "FDV-301");
  }
  if (!forwardNow && forward) {
    if (!ph.everForward) log(s, "ok", "Conditions conformes : vanne de dérivation en position AVANT", "FDV-301");
    else log(s, "ok", "Retour aux conditions conformes : passage AVANT rétabli", "FDV-301");
    ph.everForward = true;
  }

  // Section de régénération (efficacité ~85 %) : le lait pasteurisé chaud préchauffe le lait cru entrant.
  // En dérivation, le lait chaud ne revient plus côté régénération : le préchauffage s'effondre.
  const REGEN = exFault ? 0.55 : 0.85;
  const rawIn = b.raw.temp;
  ph.regenOut = approach(ph.regenOut, ph.feedFlow > 0 ? (forward ? rawIn + REGEN * (ph.holdEndTemp - rawIn) : 18) : ph.regenOut, 2, dt);
  ph.pastRegenOut = approach(ph.pastRegenOut, forward ? ph.holdEndTemp - REGEN * (ph.holdEndTemp - rawIn) : ph.pastRegenOut, 2, dt);
  // Section de refroidissement à l'eau glacée (groupe CH-401 / P-401)
  const chill = s.pumps["P-401"].running;
  ph.iceWater = approach(ph.iceWater, chill ? 1.5 : 12, 3, dt);
  ph.coolSectionOut = approach(ph.coolSectionOut, forward ? (chill ? 5.5 : ph.pastRegenOut) : ph.coolSectionOut, 1.5, dt);

  if (feedIssues.length) {
    p.status = "stalled";
    p.message = `Alimentation arrêtée : ${feedIssues.join(", ")}`;
  } else if (forward) {
    p.status = "normal";
    p.message = exFault
      ? `ALERTE E-301 — la production continue, lait exposé : ${Math.round(rec.exposedVolume).toLocaleString("fr-FR")} L`
      : `Pasteurisation conforme — ${ph.holdEndTemp.toFixed(1)} °C / ${ph.holdingTime.toFixed(1)} s → refroidissement`;
    const dv = (ph.feedFlow / 3600) * COMP * dt;
    if (exFault) rec.exposedVolume = Math.min(b.volumeInitial, rec.exposedVolume + dv);
    rec.forwardVolume = Math.min(b.volumeInitial, rec.forwardVolume + dv);
    s.tanks["TK-101"].volume = Math.max(0, b.volumeInitial - rec.forwardVolume);
    const buf = s.tanks["TK-401"];
    buf.volume = rec.forwardVolume;
    buf.batchId = b.id;
    buf.lastUpdate = s.time;
    ph.coolerOut = approach(ph.coolerOut, ph.coolSectionOut, 1.5, dt);
    buf.temp = ph.coolerOut;
    rec.minForwardTemp = rec.minForwardTemp === null ? ph.holdEndTemp : Math.min(rec.minForwardTemp, ph.holdEndTemp);
    rec.minHoldingTime = rec.minHoldingTime === null ? ph.holdingTime : Math.min(rec.minHoldingTime, ph.holdingTime);
  } else if (!ph.everForward && p.phaseTime < 15) {
    p.status = "normal";
    p.message = `Démarrage en dérivation (préchauffage) : ${reasons.join(", ") || "stabilisation"}`;
  } else {
    p.status = "diverting";
    p.message = `NON CONFORME — lait dérivé vers le bac de lancement (retraitement) : ${reasons.join(", ") || "transition vanne"}`;
  }
  rec.maxTemp = rec.maxTemp === null ? ph.holdEndTemp : Math.max(rec.maxTemp, ph.holdEndTemp);
  p.progress = rec.forwardVolume / b.volumeInitial;
  b.temperature = ph.holdEndTemp;

  if (rec.forwardVolume >= b.volumeInitial - 1e-6) {
    rec.status = "conforme";
    rec.endTime = s.time;
    s.line = "à nettoyer";
    s.tanks["TK-101"].volume = 0;
    s.tanks["TK-101"].batchId = null;
    ph.feedFlow = 0;
    ph.transferFlow = 0;
    ["V-103", "V-203", "V-301"].forEach((v) => setAuto(s, v, false));
    ["P-102", "P-301", "P-310"].forEach((x) => pumpAuto(s, x, false));
    log(
      s,
      "ok",
      `Pasteurisation conforme : T min ${rec.minForwardTemp?.toFixed(1)} °C, chambrage min ${rec.minHoldingTime?.toFixed(1)} s, ${rec.diversions} dérivation(s)`,
      "HT-301",
    );
    advance(s, "Refroidissement final du lait pasteurisé (tank tampon TK-401)");
  }
}

function stageCooling(s: SimState, dt: number) {
  const b = batchOf(s);
  const p = s.proc;
  const ph = s.phys;
  if (p.sub === "") {
    p.sub = "run";
    b.cooling.status = "en cours";
  }
  p.phaseTime += dt;
  pumpAuto(s, "P-401", true);
  setAuto(s, "V-305", false);
  const chill = s.pumps["P-401"].running;
  ph.iceWater = approach(ph.iceWater, chill ? 1.5 : 12, 3, dt);
  // Double enveloppe du tank tampon alimentée en eau glacée
  ph.coolerOut = approach(ph.coolerOut, chill ? 3.6 : 9, chill ? 2 : 12, dt);
  s.tanks["TK-401"].temp = ph.coolerOut;
  setAuto(s, "V-401", ph.coolerOut <= s.rules.maxStorageTemp);
  b.temperature = ph.coolerOut;
  p.progress = clamp(p.phaseTime / 8, 0, 1);
  if (p.phaseTime >= 8) {
    if (ph.coolerOut > s.rules.maxStorageTemp) {
      p.status = "stalled";
      p.message = `Tank tampon à ${ph.coolerOut.toFixed(1)} °C > ${s.rules.maxStorageTemp} °C : transfert vers stockage bloqué${chill ? "" : " (P-401 à l'arrêt)"}`;
      return;
    }
    if (!s.valves["V-401"].open) {
      p.status = "stalled";
      p.message = "Transfert bloqué : V-401 fermée";
      return;
    }
    b.cooling = { status: "conforme", outletTemp: ph.coolerOut, time: s.time };
    log(s, "ok", `Refroidissement conforme : tank tampon à ${ph.coolerOut.toFixed(1)} °C, V-401 ouverte`, "TK-401");
    advance(s, "Stockage : remplissage de la cuve de destination");
  } else {
    p.status = "normal";
    p.message = `Refroidissement tank tampon : ${ph.coolerOut.toFixed(1)} °C (objectif ≤ ${s.rules.maxStorageTemp} °C)`;
  }
}

function stageStorage(s: SimState, dt: number) {
  const b = batchOf(s);
  const p = s.proc;
  const ph = s.phys;
  if (p.sub === "") p.sub = "check";
  pumpAuto(s, "P-401", true);
  pumpAuto(s, "P-402", true);
  ph.coolerOut = approach(ph.coolerOut, s.pumps["P-401"].running ? 3.6 : 9, s.pumps["P-401"].running ? 2 : 12, dt);
  s.tanks["TK-401"].temp = ph.coolerOut;
  ph.storageFlow = 0;
  const target = b.targetTank;
  STORAGE_TANKS.forEach((id) => setAuto(s, s.tanks[id].inletValve!, id === target));
  setAuto(s, "V-401", true);
  if (!target) {
    p.status = "hold";
    p.message = "Sélectionnez une cuve de destination";
    return;
  }
  const t = s.tanks[target];
  if (t.batchId && t.batchId !== b.id) {
    if (p.sub !== "mix") log(s, "alarm", `MÉLANGE DE LOTS INTERDIT : ${target} contient déjà ${t.batchId}. Choisissez une autre cuve.`, target);
    p.sub = "mix";
    p.status = "blocked";
    p.message = `Mélange interdit : ${target} contient ${t.batchId} — choisir une autre cuve`;
    b.stages[4] = "blocked";
    return;
  }
  if (t.volume + (b.volumeInitial - p.transferred) > t.capacity) {
    p.status = "blocked";
    p.message = `Capacité insuffisante dans ${target}`;
    return;
  }
  if (p.sub === "mix") {
    p.sub = "check";
    b.stages[4] = "active";
    log(s, "info", `Nouvelle cuve de destination : ${target}`, target);
  }
  const others = STORAGE_TANKS.filter((id) => id !== target && s.valves[s.tanks[id].inletValve!].open);
  const issues = closedNames(s, ["V-401", t.inletValve!], ["P-402"]);
  if (others.length) issues.push(`vanne(s) d'entrée ${others.map((o) => s.tanks[o].inletValve).join(", ")} ouverte(s) — risque de mélange`);
  if (ph.coolerOut > s.rules.maxStorageTemp) issues.push(`produit à ${ph.coolerOut.toFixed(1)} °C`);
  if (issues.length) {
    p.status = "stalled";
    p.message = `Remplissage arrêté : ${issues.join(", ")}`;
    return;
  }
  p.status = "normal";
  p.message = `Remplissage de ${target} avec ${b.id}`;
  b.filling = "en cours";
  ph.storageFlow = 18000;
  p.phaseTime += dt;
  const dv = Math.min((ph.storageFlow / 3600) * COMP * dt, b.volumeInitial - p.transferred);
  p.transferred += dv;
  t.volume += dv;
  s.tanks["TK-401"].volume = Math.max(0, b.volumeInitial - p.transferred);
  t.batchId = b.id;
  t.temp = approach(t.temp, ph.coolerOut, 2, dt);
  t.lastUpdate = s.time;
  b.temperature = t.temp;
  p.progress = p.transferred / b.volumeInitial;
  if (p.transferred >= b.volumeInitial - 1e-6) {
    b.tankId = target;
    b.filling = "rempli";
    ph.storageFlow = 0;
    setAuto(s, t.inletValve!, false);
    setAuto(s, "V-401", false);
    setAuto(s, "FDV-301", false);
    pumpAuto(s, "P-401", false);
    pumpAuto(s, "P-402", false);
    s.tanks["TK-401"].volume = 0;
    s.tanks["TK-401"].batchId = null;
    log(s, "ok", `${b.id} stocké dans ${target} (${b.volumeInitial} L)`, target);
    advance(s, "Vérification post-procédé — station MilkScan AI 2");
  }
}

function stageScreening2(s: SimState, dt: number) {
  const b = batchOf(s);
  const p = s.proc;
  const tk = b.tankId ? s.tanks[b.tankId] : null;
  if (p.sub === "") p.sub = "sample";
  if (p.sub === "sample" || p.sub === "measure") {
    const sampling = p.phaseTime < 5;
    setAuto(s, "SV-601", sampling);
    if (tk?.outletValve) setAuto(s, tk.outletValve, sampling);
    if (sampling) {
      const issues = closedNames(s, ["SV-601", ...(tk?.outletValve ? [tk.outletValve] : [])], []);
      if (issues.length) {
        p.status = "stalled";
        p.message = `Prélèvement impossible : ${issues.join(", ")}`;
        return;
      }
    }
    p.status = "normal";
    p.phaseTime += dt;
    s.phys.sampleLevel2 = clamp(p.phaseTime / 2, 0, 1);
    p.progress = clamp(p.phaseTime / 6, 0, 1);
    if (p.phaseTime >= 2) {
      p.sub = "measure";
      p.message = "Vérification post-procédé (données simulées) — ne remplace pas l'analyse microbiologique";
    } else p.message = `Prélèvement dans ${b.tankId} via SV-601`;
    if (p.phaseTime >= 6) {
      const r = screenPost(b.post, s.rules, s.time);
      b.screening2 = r;
      setAuto(s, "SV-601", false);
      if (tk?.outletValve) setAuto(s, tk.outletValve, false);
      const lvl = r.decision === "CONFORME" ? "ok" : r.decision === "VERIF_LABO" ? "warn" : "alarm";
      log(s, lvl, `Station 2 — ${b.id} : ${DECISION_LABEL[r.decision]}${r.reasons.length ? " (" + r.reasons.join(", ") + ")" : ""}`, "ST-601");
      if (r.decision === "CONFORME") advance(s, "Libération : contrôle des exigences");
      else if (r.decision === "VERIF_LABO") {
        p.sub = "hold";
        b.stages[5] = "warning";
      } else {
        b.stages[5] = "blocked";
        advance(s, "Libération : contrôle des exigences");
      }
    }
    return;
  }
  if (p.sub === "hold") {
    p.status = "hold";
    p.message = `${b.id} EN ATTENTE dans ${b.tankId} — vérification laboratoire requise`;
  }
}

export function releaseChecks(s: SimState, b: Batch) {
  const tk = b.tankId ? s.tanks[b.tankId] : null;
  return [
    { label: "Lait cru accepté par MilkScan AI", ok: b.milkscan?.decision === "ACCEPTÉ" },
    { label: "Pasteurisation conforme (T° + chambrage)", ok: b.pasteurization.status === "conforme" },
    { label: "Refroidissement ≤ T max stockage", ok: b.cooling.status === "conforme" },
    { label: "Cuve dédiée, sans mélange de lots", ok: !!tk && tk.kind === "storage" && tk.batchId === b.id },
    { label: "Vérification post-procédé (station 2 / labo)", ok: b.screening2?.decision === "CONFORME" || b.lab2 === "conforme" },
    { label: "Aucun lait exposé à l'anomalie de l'échangeur E-301", ok: b.pasteurization.exposedVolume <= 0 },
  ];
}

export function finalStatus(s: SimState, b: Batch): Batch["release"] {
  if (b.milkscan?.decision === "REFUSÉ") return "REJETÉ";
  if (b.pasteurization.exposedVolume > 0) return "REJETÉ"; // passé par l'échangeur en anomalie : lot affecté, bloqué
  if (b.lab2 === "non conforme" || (b.screening2?.decision === "NON_CONFORME" && b.lab2 !== "conforme")) return "REJETÉ";
  return releaseChecks(s, b).every((c) => c.ok) ? "LIBÉRÉ" : "EN_ATTENTE";
}

function stageRelease(s: SimState, dt: number) {
  const b = batchOf(s);
  const p = s.proc;
  if (p.sub === "") {
    p.sub = "check";
    p.message = "Contrôle de l'ensemble des exigences de libération";
  }
  p.phaseTime += dt;
  p.progress = clamp(p.phaseTime / 5, 0, 1);
  if (p.sub === "check" && p.phaseTime >= 3) {
    p.sub = "done";
    b.release = finalStatus(s, b);
    b.releaseTime = s.time;
    if (b.release === "LIBÉRÉ") {
      log(s, "ok", `${b.id} LIBÉRÉ — toutes les exigences sont satisfaites`, "REL-701");
      p.message = `${b.id} LIBÉRÉ`;
    } else if (b.release === "REJETÉ") {
      b.stages[6] = "blocked";
      log(
        s,
        "alarm",
        b.pasteurization.exposedVolume > 0
          ? `${b.id} REJETÉ à la libération : ${Math.round(b.pasteurization.exposedVolume).toLocaleString("fr-FR")} L exposés à l'anomalie de l'échangeur E-301`
          : `${b.id} REJETÉ à la libération`,
        "REL-701",
      );
      p.message = `${b.id} REJETÉ`;
    } else {
      b.stages[6] = "warning";
      log(s, "warn", `${b.id} EN ATTENTE — exigences non satisfaites`, "REL-701");
      p.message = `${b.id} EN ATTENTE`;
    }
  }
  if (b.release === "LIBÉRÉ") s.phys.gateOpen = clamp(s.phys.gateOpen + dt / 1.5, 0, 1);
  if (p.phaseTime >= 5) {
    if (b.stages[6] === "active") b.stages[6] = "done";
    nextBatch(s);
  }
}

// ───────────────────────────── Capteurs & télémétrie ─────────────────────────────

function setSensor(s: SimState, id: string, v: number) {
  const x = s.sensors[id];
  x.value = v;
  x.inAlarm = (x.alarmLow !== null && v < x.alarmLow) || (x.alarmHigh !== null && v > x.alarmHigh);
}

function updateSensors(s: SimState) {
  const t = s.time;
  const ph = s.phys;
  const b = batchOf(s);
  const st = s.proc.stage;
  setSensor(s, "FT-101", ph.receptionFlow > 0 ? ph.receptionFlow + jitter(t, 1, 120) : 0);
  setSensor(s, "LT-101", (s.tanks["TK-101"].volume / s.tanks["TK-101"].capacity) * 100);
  setSensor(s, "TT-101", (b?.raw.temp ?? 4) + jitter(t, 2, 0.05));
  const raw = b?.raw ?? { ph: 7, ec25: 0, temp: 20, turbV: 4.2 };
  // Pasteurisation
  setSensor(s, "LT-301", 55 + (ph.feedFlow > 0 ? jitter(t, 7, 3) : 0));
  setSensor(s, "FT-301", ph.feedFlow > 0 ? ph.feedFlow + jitter(t, 8, 25) : 0);
  setSensor(s, "PI-301", ph.pressure + (ph.feedFlow > 0 ? jitter(t, 9, 0.03) : 0));
  setSensor(s, "TT-302", ph.holdStartTemp);
  setSensor(s, "TT-303", ph.holdEndTemp);
  setSensor(s, "HT-301", ph.holdingTime);
  setSensor(s, "TT-310", ph.hwTemp);
  // Instrumentation complémentaire du pasteurisateur (valeurs simulées)
  const fwd = s.valves["FDV-301"].open && s.valves["FDV-301"].moving <= 0;
  const feedOn = ph.feedFlow > 0;
  const pPast = feedOn && fwd ? ph.pressure + 0.6 + jitter(t, 30, 0.02) : 0.2;
  setSensor(s, "PI-302", pPast);
  setSensor(s, "PDT-301", s.exchanger === "active" ? -0.35 + jitter(t, 32, 0.02) : pPast - s.sensors["PI-301"].value);
  // Le différentiel n'a pas de seuil fixe (il est négatif en dérivation normale) : l'alarme suit l'anomalie de l'échangeur.
  s.sensors["PDT-301"].inAlarm = s.exchanger === "active";
  setSensor(s, "TT-311", s.pumps["P-310"].running ? ph.hwTemp - (feedOn ? 6 : 1) : ph.hwTemp);
  const tcvS = s.valves["TCV-310"];
  setSensor(s, "PT-315", tcvS.open && tcvS.opening > 0 ? 0.3 + tcvS.opening * 0.025 : 0);
  const milkEc = b ? fromEc25(b.raw.ec25, ph.coolSectionOut, s.rules.alpha) : 0;
  setSensor(s, "AT-305", s.cip.active ? s.cip.cond : feedOn && fwd ? milkEc + jitter(t, 31, 0.02) : 0);
  const iw = s.pumps["P-401"].running;
  setSensor(s, "TT-403", ph.iceWater + (iw ? (feedOn && fwd ? 5 : 1.5) : 0));
  setSensor(s, "FT-901", s.cip.active && s.pumps["P-901"].running ? 12000 + jitter(t, 32, 150) : 0);
  setSensor(s, "TT-306", ph.regenOut);
  setSensor(s, "TT-304", ph.pastRegenOut);
  setSensor(s, "TT-305", ph.coolSectionOut);
  setSensor(s, "TT-401", ph.coolerOut);
  setSensor(s, "LT-401", (s.tanks["TK-401"].volume / s.tanks["TK-401"].capacity) * 100);
  setSensor(s, "TT-901", s.cip.temp + (s.cip.active ? jitter(t, 21, 0.2) : 0));
  setSensor(s, "AT-901", s.cip.cond + (s.cip.active ? jitter(t, 22, 0.3) : 0));
  setSensor(s, "TT-402", ph.iceWater);
  s.tanks["TK-310"].temp = ph.hwTemp;
  ["T-501", "T-502", "T-503"].forEach((id, i) => {
    const tk = s.tanks[id];
    setSensor(s, `LT-50${i + 1}`, (tk.volume / tk.capacity) * 100);
    setSensor(s, `TT-50${i + 1}`, tk.volume > 0 ? tk.temp + jitter(t, 10 + i, 0.03) : 4);
  });

  // Station 2
  const st2Active = st === 5 && s.proc.sub !== "" && b;
  const m2 = st2Active || (b?.screening2 && st >= 5);
  const conv2 = st2Active ? clamp((s.proc.phaseTime - 2) / 3, 0, 1) : m2 ? 1 : 0;
  const post = b?.post ?? raw;
  const mix2 = (idle: number, v: number) => idle + (v - idle) * conv2;
  const ec2 = fromEc25(post.ec25, post.temp, s.rules.alpha);
  setSensor(s, "AT-601", mix2(7.0, post.ph) + jitter(t, 13, 0.01));
  setSensor(s, "AT-602", mix2(0.05, ec2) + jitter(t, 14, 0.01));
  setSensor(s, "TT-601", mix2(20, post.temp) + jitter(t, 15, 0.04));
  setSensor(s, "AT-602C", s.sensors["AT-602"].value / (1 + s.rules.alpha * (s.sensors["TT-601"].value - 25)));
  setSensor(s, "AT-603", mix2(4.2, post.turbV) + jitter(t, 16, 0.01));
}

function sample(s: SimState) {
  if (s.time - s.lastSample < 0.5 - 1e-9) return;
  s.lastSample = s.time;
  const ph = s.phys;
  s.telemetry.push({
    t: Math.round(s.time * 10) / 10,
    holdTemp: Math.round(ph.holdEndTemp * 10) / 10,
    reqTemp: s.rules.requiredTemp,
    hwTemp: Math.round(ph.hwTemp * 10) / 10,
    coolerOut: Math.round(ph.coolerOut * 10) / 10,
    regenOut: Math.round(ph.regenOut * 10) / 10,
    feedFlow: Math.round(ph.feedFlow),
    receptionFlow: Math.round(ph.receptionFlow + ph.transferFlow * 0),
  });
  if (s.telemetry.length > 900) s.telemetry.splice(0, s.telemetry.length - 900);
}

// ───────────────────────────── Pas de simulation ─────────────────────────────

export function tick(s: SimState, dt = DT, force = false) {
  if (s.cip.active) {
    if (s.emergency || (s.paused && !force)) return;
    s.time = Math.round((s.time + dt) * 1000) / 1000;
    cipTick(s, dt);
    updateSensors(s);
    sample(s);
    return;
  }
  if (!s.running || s.emergency || s.finished) return;
  if (s.paused && !force) return;
  s.time = Math.round((s.time + dt) * 1000) / 1000;
  // Remise à zéro des débits non concernés par l'étape courante
  const st = s.proc.stage;
  if (st !== 1) s.phys.receptionFlow = 0;
  if (st !== 2) s.phys.transferFlow = 0;
  if (st !== 2) s.phys.feedFlow = 0;
  if (st !== 2) s.phys.pressure = 0.2;
  if (st < 2 || st > 4) {
    s.phys.hwTemp = approach(s.phys.hwTemp, s.rules.hwSetpoint, 6, dt);
    if (s.valves["TCV-310"].mode === "auto") s.valves["TCV-310"].opening = 0;
  }
  if (st < 2 || st > 4) {
    s.phys.iceWater = approach(s.phys.iceWater, 2, 6, dt);
    if (s.valves["FCV-301"].mode === "auto") s.valves["FCV-301"].opening = 0;
  }
  if (s.valves["FDV-301"].moving > 0 && st !== 2) s.valves["FDV-301"].moving = Math.max(0, s.valves["FDV-301"].moving - dt);
  if (st !== 6) s.phys.gateOpen = Math.max(0, s.phys.gateOpen - dt / 1.5);
  if (st > 0 && s.phys.truckOffset > 0 && st < 7) s.phys.truckOffset = 0;
  if (st === 0 && s.proc.sub === "decision") s.phys.truckOffset = 0;

  switch (st) {
    case 0:
      stageArrival(s, dt);
      break;
    case 1:
      stageUnloading(s, dt);
      break;
    case 2:
      stagePasteurization(s, dt);
      break;
    case 3:
      stageCooling(s, dt);
      break;
    case 4:
      stageStorage(s, dt);
      break;
    case 5:
      stageScreening2(s, dt);
      break;
    case 6:
      stageRelease(s, dt);
      break;
  }
  updateSensors(s);
  sample(s);
  void HOLDING_TUBE_VOLUME_L;
}

// ───────────────────────────── Commandes ─────────────────────────────

export function applySafeState(s: SimState) {
  if (s.cip.active) {
    s.cip.active = false;
    s.line = "à nettoyer";
    log(s, "alarm", "Nettoyage NEP interrompu par l'arrêt d'urgence : la ligne reste à nettoyer", "CIP-901");
  }
  Object.values(s.pumps).forEach((p) => {
    p.running = false;
    p.mode = "auto";
  });
  Object.values(s.valves).forEach((v) => {
    if (v.kind === "diversion" && v.open) v.moving = 0.8;
    v.open = false;
    v.opening = 0;
    v.mode = "auto";
  });
  const ph = s.phys;
  ph.receptionFlow = ph.transferFlow = ph.feedFlow = ph.storageFlow = 0;
  ph.pressure = 0.2;
}

/** Avance jusqu'au changement d'étape (ou arrêt sur blocage/attente). Retourne la raison d'arrêt. */
export function stepToNextStage(s: SimState): string | null {
  const startStage = s.proc.stage;
  const startBatch = s.proc.batchIndex;
  for (let i = 0; i < 4000; i++) {
    tick(s, DT, true);
    if (s.finished || s.emergency) return null;
    if (s.proc.stage !== startStage || s.proc.batchIndex !== startBatch) return null;
    if (i > 5 && ["hold", "blocked", "diverting", "stalled"].includes(s.proc.status)) return s.proc.message;
  }
  return "Délai maximal atteint";
}

// ───────────────────────────── Nettoyage en place (NEP / CIP) ─────────────────────────────

export const CIP_PHASES = [
  { label: "Pré-rinçage à l'eau", fluid: "water", dur: 6, temp: 45, cond: 0.4, tank: "TK-901" },
  { label: "Lavage soude 1,5 % à 75 °C", fluid: "caustic", dur: 10, temp: 75, cond: 78, tank: "TK-902" },
  { label: "Rinçage intermédiaire", fluid: "water", dur: 5, temp: 40, cond: 0.5, tank: "TK-901" },
  { label: "Lavage acide 0,8 % à 65 °C", fluid: "acid", dur: 8, temp: 65, cond: 38, tank: "TK-903" },
  { label: "Rinçage final à l'eau", fluid: "water", dur: 5, temp: 20, cond: 0.3, tank: "TK-901" },
] as const;
export const CIP_TOTAL = CIP_PHASES.reduce((a, p) => a + p.dur, 0);

/** Le NEP n'est possible que lorsque la ligne de pasteurisation et le tank tampon sont vides. */
export function cipBlockReason(s: SimState): string | null {
  if (s.cip.active) return "Nettoyage déjà en cours";
  if (s.emergency) return "Arrêt d'urgence actif";
  if (!s.started || s.finished) return null;
  const st = s.proc.stage;
  if (st === 0 && s.proc.sub !== "leave") return null;
  if (st >= 5) return null;
  return "Du lait est présent dans la ligne (étapes 2 à 5) : attendre la fin du stockage";
}

export function startCip(s: SimState): string | null {
  const why = cipBlockReason(s);
  if (why) {
    log(s, "warn", `Nettoyage refusé : ${why}`, "CIP-901");
    return why;
  }
  s.cip.active = true;
  s.cip.phase = 0;
  s.cip.phaseTime = 0;
  s.paused = false;
  s.line = "nettoyage";
  log(s, "info", `Nettoyage en place (NEP) démarré — ${CIP_PHASES.length} phases`, "CIP-901");
  log(s, "info", `NEP phase 1 : ${CIP_PHASES[0].label}`, "CIP-901");
  return null;
}

function cipTick(s: SimState, dt: number) {
  const c = s.cip;
  const ph = CIP_PHASES[c.phase];
  ["P-901", "P-301"].forEach((x) => pumpAuto(s, x, true));
  pumpAuto(s, "P-310", ph.temp > 50);
  ["V-301", "V-305"].forEach((v) => setAuto(s, v, true));
  const fcv = s.valves["FCV-301"];
  if (fcv.mode === "auto") {
    fcv.open = true;
    fcv.opening = 100;
  }
  const tcv = s.valves["TCV-310"];
  if (tcv.mode === "auto") {
    tcv.open = ph.temp > 50;
    tcv.opening = ph.temp > 50 ? 60 : 0;
  }
  // La vanne de dérivation est cyclée pour nettoyer ses deux sorties (AVANT et DÉRIVATION).
  const fdv = s.valves["FDV-301"];
  if (fdv.mode === "auto") {
    const want = Math.floor(c.phaseTime / 2.5) % 2 === 0;
    if (fdv.open !== want) {
      fdv.open = want;
      fdv.moving = 0.8;
    }
  }
  if (fdv.moving > 0) fdv.moving = Math.max(0, fdv.moving - dt);
  const issues = closedNames(s, ["V-301", "V-305"], ["P-901", "P-301"]);
  if (issues.length) {
    s.proc.message = `NEP arrêté : ${issues.join(", ")}`;
    return;
  }
  c.phaseTime += dt;
  c.temp = approach(c.temp, ph.temp, 1.5, dt);
  c.cond = approach(c.cond, ph.cond, 1.0, dt);
  // Les sondes de la ligne suivent la solution de nettoyage
  const P = s.phys;
  P.productHeatTemp = P.holdStartTemp = P.holdEndTemp = P.regenOut = P.pastRegenOut = P.coolSectionOut = c.temp;
  P.holdingTime = 0;
  P.feedFlow = 0;
  P.compliant = false;
  if (c.phaseTime >= ph.dur) {
    log(s, "ok", `NEP : ${ph.label} terminé (${c.temp.toFixed(0)} °C, ${c.cond.toFixed(1)} mS/cm)`, "CIP-901");
    c.phase += 1;
    c.phaseTime = 0;
    if (c.phase >= CIP_PHASES.length) {
      c.active = false;
      c.phase = 0;
      c.cycles += 1;
      c.lastEnd = s.time;
      s.line = "propre";
      ["P-901", "P-301", "P-310"].forEach((x) => pumpAuto(s, x, false));
      ["V-301", "V-305"].forEach((v) => setAuto(s, v, false));
      if (fcv.mode === "auto") fcv.opening = 0;
      if (tcv.mode === "auto") tcv.opening = 0;
      setAuto(s, "FDV-301", false);
      log(s, "ok", "Nettoyage NEP terminé : ligne propre, prête pour la production", "CIP-901");
    } else log(s, "info", `NEP phase ${c.phase + 1} : ${CIP_PHASES[c.phase].label}`, "CIP-901");
  }
}

export function cipProgress(s: SimState) {
  if (!s.cip.active) return s.line === "propre" && s.cip.cycles > 0 ? 1 : 0;
  const done = CIP_PHASES.slice(0, s.cip.phase).reduce((a, p) => a + p.dur, 0) + s.cip.phaseTime;
  return done / CIP_TOTAL;
}
