/**
 * Format des données envoyées par le jumeau numérique 3D (frontend/web-app, route /usine-3d).
 * Toutes les valeurs sont SIMULÉES : il ne s'agit pas de mesures d'un automate réel.
 */
export interface TwinSensor {
  id: string;
  label: string;
  zone: string;
  value: number;
  unit: string;
  alarmLow: number | null;
  alarmHigh: number | null;
  inAlarm: boolean;
}

export interface TwinValve {
  id: string;
  name: string;
  kind: string;
  state: string;
  open: boolean;
  opening: number;
  mode: string;
}

export interface TwinPump {
  id: string;
  name: string;
  running: boolean;
  speed: number;
  mode: string;
  powerKw: number;
  currentA: number;
}

export interface TwinTank {
  id: string;
  name: string;
  kind: string;
  volume: number;
  capacity: number;
  levelPct: number;
  temp: number;
  batchId: string | null;
}

export interface TwinBatch {
  id: string;
  farm: string;
  volume: number;
  milkscan: string | null;
  pasteurization: string;
  diversions: number;
  /** Litres sent forward during the E-301 exchanger anomaly (exposed milk: the batch is affected). */
  exposedVolume?: number;
  tankId: string | null;
  verification: string | null;
  release: string;
  stages: string[];
}

export interface TwinEvent {
  id: number;
  t: number;
  clock: string;
  level: 'info' | 'ok' | 'warn' | 'alarm';
  text: string;
  equipmentId?: string;
}

export interface TwinSnapshot {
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
  sensors: TwinSensor[];
  valves: TwinValve[];
  pumps: TwinPump[];
  tanks: TwinTank[];
  batches: TwinBatch[];
}

export interface TwinPayload {
  snapshot: TwinSnapshot;
  events?: TwinEvent[];
}

export interface TwinHistoryPoint {
  sentAt: string;
  simTime: number;
  state: string;
  feedFlow: number;
  holdTemp: number;
  requiredTemp: number;
  regenOut: number;
  bufferTemp: number;
  hwTemp: number | null;
  cipTemp: number;
}

/** Lot archivé à la fin d'un scénario complet (production TERMINÉ), avec les événements de la session. */
export interface TwinArchiveEntry {
  sessionId: string;
  batchId: string;
  archivedAt: string;
  scenarioId: number | null;
  scenarioName: string | null;
  batch: TwinBatch;
  events: TwinEvent[];
}
