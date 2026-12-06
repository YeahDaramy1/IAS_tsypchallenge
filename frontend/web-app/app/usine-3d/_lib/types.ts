// Types du jumeau numérique MilkScan AI (simulation de démonstration).
// Toutes les valeurs sont simulées : ce n'est pas un automate (API) certifié.

export type StageId =
  | "reception"
  | "unloading"
  | "pasteurization"
  | "cooling"
  | "storage"
  | "screening2"
  | "release";

export type StageStatus = "pending" | "active" | "done" | "blocked" | "warning";

export type Fluid = "raw" | "preheated" | "hot" | "pasteurized" | "cooled" | "water" | "hotwater" | "steam" | "rejected" | "caustic" | "acid";

export type Level = "habituel" | "à surveiller" | "anormal";

export type Decision1 = "ACCEPTER" | "EN_ATTENTE" | "REJETER";
export type Decision2 = "CONFORME" | "VERIF_LABO" | "NON_CONFORME";
export type ReleaseStatus = "EN_ATTENTE" | "LIBÉRÉ" | "REJETÉ";

export type ProcessStatus = "idle" | "normal" | "stalled" | "hold" | "blocked" | "diverting" | "finished";

export interface RawProfile {
  /** pH à la température de mesure */
  ph: number;
  /** Conductivité normalisée à 25 °C (mS/cm) — la valeur brute mesurée est dérivée */
  ec25: number;
  /** Température du lait (°C) */
  temp: number;
  /** Tension du capteur de turbidité SEN0189 (V), indicatif uniquement */
  turbV: number;
}

export interface ScreeningResult<D> {
  ph: number;
  ec: number;
  ec25: number;
  temp: number;
  turbV: number;
  levels: { ph: Level; ec25: Level; temp: Level };
  decision: D;
  reasons: string[];
  time: number;
}

export interface PasteurizationRecord {
  status: "non commencée" | "en cours" | "conforme" | "non conforme";
  requiredTemp: number;
  requiredHold: number;
  minForwardTemp: number | null;
  maxTemp: number | null;
  minHoldingTime: number | null;
  diversions: number;
  forwardVolume: number;
  /** Volume envoyé en avant pendant l'anomalie de l'échangeur E-301 (lait exposé : le lot est affecté). */
  exposedVolume: number;
  startTime: number | null;
  endTime: number | null;
}

export interface Batch {
  id: string;
  farm: string;
  supplier: string;
  arrivalTime: number | null;
  volumeInitial: number;
  volumeCurrent: number;
  temperature: number;
  raw: RawProfile;
  post: RawProfile;
  heatingFault: boolean;
  /** Scénario 6 : anomalie de l'échangeur à plaques E-301 */
  exchangerFault: boolean;
  /** Real reception measurement from the ESP32 prototype, when one was applied to this lot */
  probe: { seq: number; at: string; deviceId: string; ph: number | null; ec25: number | null; temp: number | null } | null;
  targetTank: string | null;
  tankId: string | null;
  filling: "en attente" | "en cours" | "rempli" | "non applicable";
  /** Décision reportée depuis l'application MilkScan AI (bouton opérateur) */
  milkscan: { decision: "ACCEPTÉ" | "REFUSÉ"; time: number } | null;
  pasteurization: PasteurizationRecord;
  cooling: { status: "en attente" | "en cours" | "conforme" | "non conforme"; outletTemp: number | null; time: number | null };
  screening2: ScreeningResult<Decision2> | null;
  lab2: "conforme" | "non conforme" | null;
  release: ReleaseStatus;
  releaseTime: number | null;
  stages: StageStatus[];
  log: { t: number; text: string }[];
}

export interface Valve {
  id: string;
  name: string;
  kind: "butterfly" | "diversion" | "sampling" | "control";
  open: boolean;
  /** Ouverture en % (vanne de régulation) */
  opening: number;
  mode: "auto" | "manual";
  /** Temps de transition restant (vanne de dérivation) */
  moving: number;
}

export interface Pump {
  id: string;
  name: string;
  running: boolean;
  speed: number; // %
  mode: "auto" | "manual";
}

export interface Sensor {
  id: string;
  label: string;
  value: number;
  unit: string;
  alarmLow: number | null;
  alarmHigh: number | null;
  inAlarm: boolean;
}

export interface Tank {
  id: string;
  name: string;
  kind: "reception" | "quarantine" | "balance" | "storage" | "hotwater" | "buffer" | "cip";
  capacity: number;
  volume: number;
  temp: number;
  batchId: string | null;
  inletValve: string | null;
  outletValve: string | null;
  lastUpdate: number | null;
}

export interface SimEvent {
  id: number;
  t: number;
  level: "info" | "ok" | "warn" | "alarm";
  text: string;
  equipmentId?: string;
}

export interface TelemetryPoint {
  t: number;
  holdTemp: number;
  reqTemp: number;
  hwTemp: number;
  coolerOut: number;
  regenOut: number;
  feedFlow: number;
  receptionFlow: number;
}

export interface RangeRule {
  usual: [number, number];
  watch: [number, number];
}

export interface RulesConfig {
  ph: RangeRule;
  ec25: RangeRule;
  tempReception: RangeRule;
  tempPost: RangeRule;
  alpha: number;
  pasteurProfile: string;
  requiredTemp: number;
  requiredHold: number;
  maxStorageTemp: number;
  hwSetpoint: number;
}

export interface Physics {
  receptionFlow: number; // L/h
  transferFlow: number;
  feedFlow: number;
  productHeatTemp: number;
  holdStartTemp: number;
  holdEndTemp: number;
  holdingTime: number; // s
  hwTemp: number;
  /** Lait cru préchauffé en sortie de section de régénération (TT-306) */
  regenOut: number;
  /** Lait pasteurisé après cession de chaleur en régénération (TT-304) */
  pastRegenOut: number;
  /** Sortie de la section de refroidissement eau glacée de E-301 (TT-305) */
  coolSectionOut: number;
  /** Température du tank tampon de lait pasteurisé TK-401 (TT-401) */
  coolerOut: number;
  iceWater: number;
  pressure: number;
  compliant: boolean;
  compliantFor: number;
  everForward: boolean;
  sampleLevel1: number; // 0..1 chambre station 1
  sampleLevel2: number;
  truckOffset: number; // 0 = à quai, 1 = absent
  gateOpen: number; // 0..1
  storageFlow: number;
}

export interface ProcessState {
  batchIndex: number;
  stage: number; // 0..6
  phaseTime: number;
  progress: number;
  status: ProcessStatus;
  message: string;
  transferred: number;
  /** sous-phase (ex. transfert quarantaine) */
  sub: string;
}

export interface SimState {
  scenarioId: number;
  time: number;
  running: boolean;
  started: boolean;
  paused: boolean;
  emergency: boolean;
  finished: boolean;
  rules: RulesConfig;
  batches: Batch[];
  proc: ProcessState;
  valves: Record<string, Valve>;
  pumps: Record<string, Pump>;
  sensors: Record<string, Sensor>;
  tanks: Record<string, Tank>;
  phys: Physics;
  events: SimEvent[];
  telemetry: TelemetryPoint[];
  eventSeq: number;
  lastSample: number;
  fault: "none" | "active" | "cleared";
  /** Anomalie de l'échangeur à plaques E-301 (encrassement + différentiel de pression inversé) */
  exchanger: "none" | "active" | "cleared";
  /** État hygiénique de la ligne de pasteurisation */
  line: "propre" | "en production" | "à nettoyer" | "nettoyage";
  cip: CipState;
}

export interface CipState {
  active: boolean;
  phase: number;
  phaseTime: number;
  temp: number;
  cond: number;
  cycles: number;
  lastEnd: number | null;
}
