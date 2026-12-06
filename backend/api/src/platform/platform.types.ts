/**
 * Ingestion contract of the platform (one API, three sources).
 *
 *   POST /api/v1/ingest      X-Device-Id + X-Device-Key  (authentication is mandatory)
 *
 * Idempotency key: (deviceId, seq). `seq` is a per-device counter the sender increments for
 * every new record and keeps unchanged on retries.
 */
export const SCHEMA_VERSION = 2;

/** Source tag carried by every record, everywhere: physical and simulated data never mix. */
export type Source = 'physical_iot' | 'simulation_3d' | 'dmz_tag';
export const SOURCES: Source[] = ['physical_iot', 'simulation_3d', 'dmz_tag'];

export type RecordType =
  'measurement' | 'evaluation' | 'simulation_status' | 'tag_value';

/** What each source may send. */
export const ALLOWED_TYPES: Record<Source, RecordType[]> = {
  physical_iot: ['measurement', 'evaluation'],
  simulation_3d: ['measurement', 'evaluation', 'simulation_status'],
  dmz_tag: ['tag_value'],
};

/** IoT status vocabulary (quality of a record or reading). */
export type QualityStatus =
  | 'valid'
  | 'invalid'
  | 'incomplete'
  | 'sensor_unavailable'
  | 'uncalibrated'
  | 'acquisition_error';
/** Statuses a device may report about its own acquisition. */
export const DEVICE_STATUSES = [
  'valid',
  'sensor_unavailable',
  'uncalibrated',
  'acquisition_error',
] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];
/** Evaluation vocabulary. */
export type Decision = 'favorable' | 'unfavorable';
/** Local routing decided by the ESP32 at the reception bay. */
export type Route = 'accept_to_reception' | 'reject_tanker';

export interface Envelope<P = unknown> {
  schemaVersion: number;
  source: Source;
  deviceId: string;
  seq: number;
  type: RecordType;
  assetTag: string;
  eventTime: string; // when it happened (sender clock); arrival time is recorded by the platform
  payload: P;
}

export interface Reading {
  quantity: 'ph' | 'conductivity' | 'temperature';
  value: number | null;
  unit: string;
  status?: DeviceStatus;
}
export interface MeasurementPayload {
  sampleId: string;
  tankerId?: string;
  status?: DeviceStatus;
  readings: Reading[];
}
export interface EvaluationPayload {
  evaluationId: string;
  sampleId: string;
  decision: Decision;
  route: Route;
  model: string;
  score?: number;
  basedOnSeq?: number[];
}
export type SimStatus = 'received' | 'started' | 'failed';
export interface SimulationStatusPayload {
  startEventId: string;
  status: SimStatus;
  simSessionId?: string;
  lotId?: string;
  detail?: string;
}
export interface TagValuePayload {
  tag: string;
  value: number | string;
  unit: string;
  quality: 'good' | 'uncertain' | 'bad';
}

export const UNITS: Record<Reading['quantity'], string> = {
  ph: 'pH',
  conductivity: 'mS/cm',
  temperature: '°C',
};
export const RANGES: Record<Reading['quantity'], [number, number]> = {
  ph: [0, 14],
  conductivity: [0, 25],
  temperature: [-5, 95],
};
/** Readings a sample needs before an evaluation of it can start production. */
export const REQUIRED_READINGS: Reading['quantity'][] = [
  'ph',
  'conductivity',
  'temperature',
];

/** HTTP answer of the ingestion API. */
export type Outcome = 'delivered' | 'duplicate' | 'invalid';
export interface Ack {
  outcome: Outcome;
  deviceId: string;
  seq: number | null;
  status: QualityStatus;
  reasons: string[];
  /** 409 only: whether the retried body equals the stored one. */
  samePayload?: boolean;
  production?: { startEventId: string; status: StartStatus; created: boolean };
  noStart?: string;
}

/** Stored record (event store). */
export interface StoredEvent {
  source: Source;
  deviceId: string;
  seq: number;
  type: string;
  assetTag: string | null;
  eventTime: string | null;
  receivedAt: string;
  status: QualityStatus;
  reasons: string[];
  sampleId: string | null;
  payload: unknown;
  payloadHash: string;
}

export interface SamplePoint {
  source: Source;
  assetTag: string;
  signal: string;
  eventTime: string;
  value: number | null;
  unit: string;
  status: QualityStatus;
  deviceId: string;
  seq: number;
}

export interface Sample {
  sampleId: string;
  source: Source;
  deviceId: string;
  assetTag: string;
  tankerId: string | null;
  eventTime: string;
  status: QualityStatus;
  readings: (Reading & { seq: number })[];
  measurementSeqs: number[];
}

export interface Evaluation {
  evaluationId: string;
  sampleId: string;
  source: Source;
  deviceId: string;
  seq: number;
  eventTime: string;
  decision: Decision;
  route: Route;
  model: string;
  score: number | null;
}

export type StartStatus =
  'pending' | 'delivered' | 'received' | 'started' | 'failed';
export interface ProductionStart {
  startEventId: string;
  sampleId: string;
  evaluationId: string;
  source: Source;
  deviceId: string;
  status: StartStatus;
  createdAt: string;
  deliveredAt: string | null;
  receivedAt: string | null;
  startedAt: string | null;
  simSessionId: string | null;
  lotId: string | null;
  detail: string | null;
  deliveries: number;
}

export interface StartCommand {
  type: 'production_start';
  startEventId: string;
  sampleId: string;
  evaluationId: string;
  source: Source;
  issuedAt: string;
}

/** Starts a scenario in the 3D twin (first "power on" of the ESP32 → scenario 6, heat-exchanger anomaly). */
export interface ScenarioCommand {
  type: 'scenario_start';
  commandId: string;
  scenarioId: number;
  reason: string;
  deviceId: string;
  issuedAt: string;
}

/* ───── manual events ───── */
export type ManualKind =
  'filter_change' | 'reel_change' | 'product_change' | 'micro_stop' | 'other';
export const MANUAL_KINDS: ManualKind[] = [
  'filter_change',
  'reel_change',
  'product_change',
  'micro_stop',
  'other',
];
export interface ManualEvent {
  id: string;
  kind: ManualKind;
  assetTag: string;
  eventTime: string;
  recordedAt: string;
  author: string;
  note: string | null;
  durationMin: number | null;
  /** Reminder: the same action is due again `reminderHours` after eventTime. */
  reminderHours: number | null;
  lotId: string | null;
}
