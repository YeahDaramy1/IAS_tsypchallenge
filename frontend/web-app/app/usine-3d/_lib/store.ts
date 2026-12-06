"use client";

import { create } from "zustand";
import { DEFAULT_RULES } from "./rules";
import { applySafeState, batchOf, createInitialState, decideMilkscan, finalStatus, log, startCip, stepToNextStage, STORAGE_TANKS, tick, DT } from "./engine";
import type { RulesConfig, SimState } from "./types";

export type BottomTab = "events" | "telemetry" | "dashboard" | "trace";

export interface UIState {
  selectedId: string | null;
  focus: { kind: "preset" | "object"; key: string; nonce: number };
  showLabels: boolean;
  xray: boolean;
  pheExploded: boolean;
  bottomTab: BottomTab;
  bottomOpen: boolean;
  speed: number;
  rulesOpen: boolean;
  optionsOpen: boolean;
  /** Use the ESP32 prototype's measurement for the lot waiting at reception */
  useProbe: boolean;
}

interface Store {
  sim: SimState;
  ui: UIState;
  // pilotage
  start: () => void;
  pause: () => void;
  resume: () => void;
  stepNext: () => void;
  reset: () => void;
  emergencyStop: () => void;
  rearm: () => void;
  setScenario: (id: number) => void;
  advanceRealTime: () => void;
  // équipements
  setValve: (id: string, open: boolean) => void;
  setValveAuto: (id: string) => void;
  setPump: (id: string, running: boolean) => void;
  setPumpAuto: (id: string) => void;
  setPumpSpeed: (id: string, speed: number) => void;
  setSensorAlarm: (id: string, low: number | null, high: number | null) => void;
  setTargetTank: (batchId: string, tankId: string) => void;
  milkscanDecision: (accept: boolean) => void;
  startCleaning: () => void;
  labDecision2: (batchId: string, conforme: boolean) => void;
  leaveOnHold: () => void;
  clearFault: () => void;
  clearExchangerFault: () => void;
  /** Alerte E-301 : l'opérateur arrête la production (pause) avant de réparer. */
  stopForExchanger: () => void;
  applyProbe: (r: { seq: number; eventTime: string; deviceId: string; ph: number | null; ec25: number | null; temp: number | null }) => void;
  drainTank: (tankId: string) => void;
  setRules: (r: Partial<RulesConfig>) => void;
  resetRules: () => void;
  // interface
  select: (id: string | null) => void;
  focusPreset: (key: string) => void;
  focusObject: (id: string) => void;
  setUI: (u: Partial<UIState>) => void;
}

const initialUI: UIState = {
  selectedId: null,
  focus: { kind: "preset", key: "usine", nonce: 0 },
  showLabels: true,
  xray: false,
  pheExploded: false,
  bottomTab: "events",
  bottomOpen: false,
  speed: 1,
  rulesOpen: false,
  optionsOpen: false,
  useProbe: true,
};

export const useSim = create<Store>((set, get) => {
  /** Mutation sur une copie de l'état de simulation (état immuable côté React). */
  const mutate = (fn: (s: SimState) => void) => {
    const s = structuredClone(get().sim);
    fn(s);
    set({ sim: s });
  };

  return {
    sim: createInitialState(1),
    ui: initialUI,

    start: () =>
      mutate((s) => {
        if (s.emergency || s.finished) return;
        if (!s.started) {
          s.started = true;
          s.running = true;
          s.paused = false;
          s.proc.status = "normal";
          log(s, "info", "Démarrage de la simulation");
        } else if (s.paused) {
          s.paused = false;
          log(s, "info", "Reprise");
        }
      }),
    pause: () =>
      mutate((s) => {
        if ((!s.running && !s.cip.active) || s.paused) return;
        s.paused = true;
        log(s, "info", "Pause — animations et transitions figées");
      }),
    resume: () =>
      mutate((s) => {
        if ((!s.running && !s.cip.active) || !s.paused || s.emergency) return;
        s.paused = false;
        log(s, "info", "Reprise");
      }),
    stepNext: () =>
      mutate((s) => {
        if (s.emergency || s.finished) return;
        if (!s.started) {
          s.started = true;
          s.running = true;
          s.paused = true;
          s.proc.status = "normal";
          log(s, "info", "Démarrage en mode pas à pas");
        }
        const reason = stepToNextStage(s);
        if (reason) log(s, "warn", `Étape suivante interrompue : ${reason}`);
      }),
    reset: () =>
      set((st) => ({
        sim: createInitialState(st.sim.scenarioId, st.sim.rules),
        ui: { ...st.ui, selectedId: null, focus: { kind: "preset", key: "usine", nonce: st.ui.focus.nonce + 1 }, pheExploded: false },
      })),
    emergencyStop: () =>
      mutate((s) => {
        if (s.emergency) return;
        s.emergency = true;
        applySafeState(s);
        s.proc.message = "ARRÊT D'URGENCE (simulation) — pompes arrêtées, vannes en position de sécurité, dérivation forcée";
        log(s, "alarm", "ARRÊT D'URGENCE déclenché (simulation) : états de sécurité appliqués");
      }),
    rearm: () =>
      mutate((s) => {
        if (!s.emergency) return;
        s.emergency = false;
        if (s.started && !s.finished) s.paused = true;
        log(s, "warn", "Arrêt d'urgence acquitté — appuyez sur REPRENDRE pour continuer");
      }),
    setScenario: (id) =>
      set((st) => ({
        sim: createInitialState(id, st.sim.rules),
        ui: { ...st.ui, selectedId: null, focus: { kind: "preset", key: "usine", nonce: st.ui.focus.nonce + 1 } },
      })),
    advanceRealTime: () => {
      const { sim, ui } = get();
      if (sim.paused || sim.emergency) return;
      if (!sim.cip.active && (!sim.running || sim.finished)) return;
      mutate((s) => {
        for (let i = 0; i < ui.speed; i++) tick(s, DT);
      });
    },

    setValve: (id, open) =>
      mutate((s) => {
        const v = s.valves[id];
        if (!v) return;
        if (s.emergency && open) {
          log(s, "warn", `Arrêt d'urgence actif : ouverture de ${id} refusée`, id);
          return;
        }
        if (v.kind === "diversion" && open && !s.phys.compliant) {
          log(s, "alarm", "Interlock : passage AVANT refusé — conditions de pasteurisation non conformes", id);
          return;
        }
        if (v.kind === "diversion" && v.open !== open) v.moving = 0.8;
        v.mode = "manual";
        v.open = open;
        if (v.kind !== "control") v.opening = open ? 100 : 0;
        else if (!open) v.opening = 0;
        else if (v.opening === 0) v.opening = 50;
        log(s, "warn", `${id} ${v.kind === "diversion" ? (open ? "→ AVANT" : "→ DÉRIVATION") : open ? "ouverte" : "fermée"} (manuel)`, id);
      }),
    setValveAuto: (id) =>
      mutate((s) => {
        s.valves[id].mode = "auto";
        log(s, "info", `${id} repassée en mode automatique`, id);
      }),
    setPump: (id, running) =>
      mutate((s) => {
        if (s.emergency && running) {
          log(s, "warn", `Arrêt d'urgence actif : démarrage de ${id} refusé`, id);
          return;
        }
        s.pumps[id].mode = "manual";
        s.pumps[id].running = running;
        log(s, "warn", `${id} ${running ? "démarrée" : "arrêtée"} (manuel)`, id);
      }),
    setPumpAuto: (id) =>
      mutate((s) => {
        s.pumps[id].mode = "auto";
        log(s, "info", `${id} repassée en mode automatique`, id);
      }),
    setPumpSpeed: (id, speed) =>
      mutate((s) => {
        s.pumps[id].speed = speed;
      }),
    setSensorAlarm: (id, low, high) =>
      mutate((s) => {
        s.sensors[id].alarmLow = low;
        s.sensors[id].alarmHigh = high;
        log(s, "info", `Seuils ${id} : bas ${low ?? "—"} / haut ${high ?? "—"}`, id);
      }),
    setTargetTank: (batchId, tankId) =>
      mutate((s) => {
        const b = s.batches.find((x) => x.id === batchId);
        if (!b) return;
        if (b.filling === "rempli" || b.filling === "non applicable") {
          log(s, "warn", `${batchId} déjà stocké : changement de cuve impossible`);
          return;
        }
        if (b.filling === "en cours") {
          log(s, "warn", `Remplissage en cours : impossible de changer de cuve pour ${batchId}`);
          return;
        }
        const t = s.tanks[tankId];
        if (t.batchId && t.batchId !== batchId) log(s, "alarm", `Attention : ${tankId} contient déjà ${t.batchId} — mélange interdit`, tankId);
        b.targetTank = tankId;
        log(s, "info", `Cuve de destination de ${batchId} : ${tankId}`, tankId);
      }),
    milkscanDecision: (accept) =>
      mutate((s) => {
        if (s.cip.active) {
          log(s, "warn", "Nettoyage NEP en cours : décision MilkScan AI différée");
          return;
        }
        if (!decideMilkscan(s, accept)) return;
        if (s.line === "à nettoyer") log(s, "warn", "Attention : la ligne n'a pas été nettoyée depuis la dernière production");
        if (!s.started) {
          s.started = true;
          s.running = true;
          s.paused = false;
          s.proc.status = "normal";
          log(s, "info", "Démarrage de la production");
        } else if (s.paused) s.paused = false;
      }),
    startCleaning: () =>
      mutate((s) => {
        startCip(s);
      }),
    labDecision2: (batchId, conforme) =>
      mutate((s) => {
        const b = s.batches.find((x) => x.id === batchId);
        if (!b || !b.screening2 || b.screening2.decision !== "VERIF_LABO" || b.lab2) return;
        b.lab2 = conforme ? "conforme" : "non conforme";
        log(s, conforme ? "ok" : "alarm", `Résultat laboratoire (simulé) ${b.id} : ${b.lab2}`, "ST-601");
        const current = batchOf(s);
        if (current.id === b.id && s.proc.stage === 5 && s.proc.sub === "hold") {
          b.stages[5] = conforme ? "done" : "blocked";
          s.proc.stage = 6;
          s.proc.phaseTime = 0;
          s.proc.sub = "";
          s.proc.status = "normal";
          b.stages[6] = "active";
          log(s, "info", `${b.id} → Libération finale du lot`);
        } else {
          b.stages[5] = conforme ? "done" : "blocked";
          b.release = finalStatus(s, b);
          b.stages[6] = b.release === "LIBÉRÉ" ? "done" : b.release === "REJETÉ" ? "blocked" : "warning";
          b.releaseTime = s.time;
          log(s, b.release === "LIBÉRÉ" ? "ok" : "alarm", `${b.id} : ${b.release}`, "REL-701");
        }
      }),
    leaveOnHold: () =>
      mutate((s) => {
        if (s.proc.stage !== 5 || s.proc.sub !== "hold") return;
        const b = batchOf(s);
        b.release = "EN_ATTENTE";
        b.stages[6] = "warning";
        log(s, "warn", `${b.id} laissé EN ATTENTE dans ${b.tankId} (résultat labo à saisir)`, b.tankId ?? undefined);
        if (s.proc.batchIndex + 1 < s.batches.length) {
          s.proc.stage = 6;
          s.proc.sub = "done";
          s.proc.phaseTime = 4.9;
          b.releaseTime = s.time;
        } else {
          s.proc.stage = 6;
          s.proc.sub = "done";
          s.proc.phaseTime = 4.9;
        }
      }),
    clearFault: () =>
      mutate((s) => {
        if (s.fault !== "active") return;
        s.fault = "cleared";
        log(s, "ok", "Défaut vapeur acquitté : retour de l'eau chaude à la consigne", "E-310");
      }),
    clearExchangerFault: () =>
      mutate((s) => {
        if (s.exchanger !== "active") return;
        s.exchanger = "cleared";
        log(s, "ok", "Échangeur E-301 nettoyé et contrôlé : différentiel de pression rétabli", "E-301");
      }),
    stopForExchanger: () =>
      mutate((s) => {
        if (s.exchanger !== "active" || s.paused) return;
        s.paused = true;
        log(s, "warn", "Production arrêtée par l'opérateur sur alerte de l'échangeur E-301", "E-301");
      }),
    applyProbe: (r) =>
      mutate((s) => {
        // Only while the truck waits at reception and the operator has not decided yet.
        const b = s.batches[s.proc.batchIndex];
        if (!b || s.proc.stage !== 0 || b.milkscan || s.finished || s.cip.active) return;
        if (b.probe?.seq === r.seq) return;
        b.raw = { ...b.raw, ph: r.ph ?? b.raw.ph, ec25: r.ec25 ?? b.raw.ec25, temp: r.temp ?? b.raw.temp };
        b.temperature = b.raw.temp;
        // The truck waits before the simulation runs: show the tanker temperature at once (TT-101, alarm above 10 °C).
        const tt = s.sensors["TT-101"];
        tt.value = b.raw.temp;
        tt.inAlarm = tt.alarmHigh !== null && tt.value > tt.alarmHigh;
        b.probe = { seq: r.seq, at: r.eventTime, deviceId: r.deviceId, ph: r.ph, ec25: r.ec25, temp: r.temp };
        const f = (v: number | null, d: number, u: string) => (v === null ? "indisponible" : `${v.toFixed(d)}${u}`);
        log(s, "info", `Mesure du prototype ESP32 pour ${b.id} : pH ${f(r.ph, 2, "")} · ${f(r.ec25, 2, " mS/cm")} · ${f(r.temp, 1, " °C")}`, "TRK-101");
      }),
    drainTank: (tankId) =>
      mutate((s) => {
        const t = s.tanks[tankId];
        const b = s.batches.find((x) => x.id === t.batchId);
        if (!t.batchId) return;
        if (b && b.release === "EN_ATTENTE") {
          log(s, "warn", `${tankId} : lot ${b.id} en attente — vidange refusée`, tankId);
          return;
        }
        if (s.proc.stage === 4 && batchOf(s).targetTank === tankId && s.proc.sub !== "mix" && batchOf(s).filling === "en cours") return;
        log(s, "info", `${tankId} vidangé (${b?.release === "LIBÉRÉ" ? "expédition" : "élimination"}) + NEP simulé`, tankId);
        t.volume = 0;
        t.batchId = null;
        t.temp = 4;
      }),
    setRules: (r) =>
      mutate((s) => {
        s.rules = { ...s.rules, ...r };
        if (r.requiredTemp !== undefined) s.sensors["TT-303"].alarmLow = r.requiredTemp;
        if (r.requiredHold !== undefined) s.sensors["HT-301"].alarmLow = r.requiredHold;
        if (r.maxStorageTemp !== undefined) {
          s.sensors["TT-401"].alarmHigh = r.maxStorageTemp;
          STORAGE_TANKS.forEach((_, i) => (s.sensors[`TT-50${i + 1}`].alarmHigh = r.maxStorageTemp!));
        }
        log(s, "info", "Paramètres de règle / profil modifiés");
      }),
    resetRules: () => get().setRules(structuredClone(DEFAULT_RULES)),

    select: (id) => set((st) => ({ ui: { ...st.ui, selectedId: id, focus: id ? { kind: "object", key: id, nonce: st.ui.focus.nonce + 1 } : st.ui.focus } })),
    focusPreset: (key) => set((st) => ({ ui: { ...st.ui, selectedId: null, focus: { kind: "preset", key, nonce: st.ui.focus.nonce + 1 } } })),
    focusObject: (id) => set((st) => ({ ui: { ...st.ui, selectedId: id, focus: { kind: "object", key: id, nonce: st.ui.focus.nonce + 1 } } })),
    setUI: (u) => set((st) => ({ ui: { ...st.ui, ...u } })),
  };
});

export const currentBatch = (s: SimState) => s.batches[s.proc.batchIndex];
