import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Pool } from 'pg';
import type {
  TwinArchiveEntry,
  TwinEvent,
  TwinHistoryPoint,
  TwinSnapshot,
} from './twin.types';

/** Même base que le service postgres du docker-compose du projet (port hôte 5433). */
export const DEFAULT_DATABASE_URL =
  'postgresql://ias:ias_dev_password@localhost:5433/ias';
const FULL_SNAPSHOT_EVERY_MS = 5000;
const RETRY_MS = 30000;

const SCHEMA = `
CREATE SCHEMA IF NOT EXISTS twin;
CREATE TABLE IF NOT EXISTS twin.sessions (
  id            text PRIMARY KEY,
  scenario_id   integer,
  scenario_name text,
  started_at    timestamptz NOT NULL DEFAULT now(),
  last_seen     timestamptz NOT NULL DEFAULT now(),
  last_state    text,
  measurements  integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS twin.measurements (
  id            bigserial PRIMARY KEY,
  session_id    text NOT NULL REFERENCES twin.sessions(id) ON DELETE CASCADE,
  received_at   timestamptz NOT NULL DEFAULT now(),
  sim_time      double precision,
  state         text,
  stage         integer,
  batch_id      text,
  feed_flow     double precision,
  hold_temp     double precision,
  required_temp double precision,
  regen_out     double precision,
  buffer_temp   double precision,
  hw_temp       double precision,
  cip_temp      double precision,
  compliant     boolean,
  fdv           text
);
CREATE INDEX IF NOT EXISTS measurements_session_time ON twin.measurements (session_id, received_at);
CREATE TABLE IF NOT EXISTS twin.snapshots (
  id          bigserial PRIMARY KEY,
  session_id  text NOT NULL REFERENCES twin.sessions(id) ON DELETE CASCADE,
  received_at timestamptz NOT NULL DEFAULT now(),
  sim_time    double precision,
  data        jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS snapshots_session_time ON twin.snapshots (session_id, received_at);
CREATE TABLE IF NOT EXISTS twin.events (
  session_id   text NOT NULL REFERENCES twin.sessions(id) ON DELETE CASCADE,
  event_id     integer NOT NULL,
  sim_time     double precision,
  clock        text,
  level        text,
  text         text,
  equipment_id text,
  received_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, event_id)
);
CREATE TABLE IF NOT EXISTS twin.batches (
  session_id     text NOT NULL REFERENCES twin.sessions(id) ON DELETE CASCADE,
  batch_id       text NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  farm           text,
  volume         integer,
  milkscan       text,
  pasteurization text,
  diversions     integer,
  tank_id        text,
  verification   text,
  release        text,
  stages         jsonb,
  PRIMARY KEY (session_id, batch_id)
);
-- Archive des lots des scénarios terminés : sans clé étrangère, elle survit à l'effacement des données de session.
CREATE TABLE IF NOT EXISTS twin.archive (
  session_id    text NOT NULL,
  batch_id      text NOT NULL,
  archived_at   timestamptz NOT NULL DEFAULT now(),
  scenario_id   integer,
  scenario_name text,
  batch         jsonb NOT NULL,
  events        jsonb NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY (session_id, batch_id)
);
CREATE INDEX IF NOT EXISTS archive_time ON twin.archive (archived_at DESC);
-- Reprise des scénarios déjà terminés avant la création de l'archive
INSERT INTO twin.archive (session_id, batch_id, archived_at, scenario_id, scenario_name, batch, events)
SELECT b.session_id, b.batch_id, s.last_seen, s.scenario_id, s.scenario_name,
       jsonb_build_object('id', b.batch_id, 'farm', b.farm, 'volume', b.volume, 'milkscan', b.milkscan, 'pasteurization', b.pasteurization,
         'diversions', b.diversions, 'tankId', b.tank_id, 'verification', b.verification, 'release', b.release, 'stages', b.stages),
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', e.event_id, 't', e.sim_time, 'clock', e.clock, 'level', e.level, 'text', e.text, 'equipmentId', e.equipment_id) ORDER BY e.event_id)
          FROM twin.events e WHERE e.session_id = b.session_id), '[]'::jsonb)
FROM twin.batches b JOIN twin.sessions s ON s.id = b.session_id
WHERE s.last_state = 'TERMINÉ' AND b.release <> 'À VENIR'
ON CONFLICT DO NOTHING;
`;

export interface StorageInfo {
  persistence: 'postgresql' | 'mémoire';
  connected: boolean;
  url: string | null;
  error: string | null;
}

/**
 * Persistance PostgreSQL des données du jumeau (schéma « twin »).
 * Si la base est absente ou injoignable, l'API continue en mémoire et retente la connexion.
 */
@Injectable()
export class TwinRepository implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('TwinRepository');
  private pool: Pool | null = null;
  private ready = false;
  private error: string | null = null;
  private url: string | null;
  private chain: Promise<void> = Promise.resolve();
  private lastFull = new Map<string, number>();
  private retry: NodeJS.Timeout | null = null;

  /** DATABASE_URL (chargée par ConfigModule depuis .env) ; vide = persistance désactivée. */
  constructor() {
    const v = process.env.DATABASE_URL;
    this.url = v === undefined ? DEFAULT_DATABASE_URL : v.trim() || null;
  }

  async onModuleInit() {
    if (!this.url) {
      this.log.warn(
        'DATABASE_URL vide : persistance désactivée (stockage en mémoire uniquement)',
      );
      return;
    }
    await this.connect();
  }

  async onModuleDestroy() {
    if (this.retry) clearTimeout(this.retry);
    await this.pool?.end().catch(() => undefined);
  }

  get isReady() {
    return this.ready;
  }

  info(): StorageInfo {
    return {
      persistence: this.ready ? 'postgresql' : 'mémoire',
      connected: this.ready,
      url: this.url
        ? this.url.replace(/\/\/([^:]+):[^@]*@/, '//$1:***@')
        : null,
      error: this.error,
    };
  }

  private async connect() {
    try {
      if (!this.pool) {
        this.pool = new Pool({
          connectionString: this.url!,
          max: 5,
          connectionTimeoutMillis: 3000,
        });
        this.pool.on('error', (e) => this.fail(e));
      }
      await this.pool.query(SCHEMA);
      this.ready = true;
      this.error = null;
      this.log.log(`Persistance PostgreSQL active (${this.info().url})`);
    } catch (e) {
      this.fail(e);
    }
  }

  private fail(e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (this.ready || this.error !== msg)
      this.log.warn(
        `PostgreSQL indisponible (${msg}) — stockage en mémoire, nouvelle tentative dans 30 s`,
      );
    this.ready = false;
    this.error = msg;
    if (!this.retry) {
      this.retry = setTimeout(() => {
        this.retry = null;
        void this.connect();
      }, RETRY_MS);
    }
  }

  /** Écriture ordonnée et non bloquante d'un envoi du jumeau. */
  record(s: TwinSnapshot, events: TwinEvent[]) {
    if (!this.ready || !this.pool) return;
    const pool = this.pool;
    this.chain = this.chain
      .then(async () => {
        const c = await pool.connect();
        let broken: Error | undefined;
        try {
          await c.query('BEGIN');
          await c.query(
            `INSERT INTO twin.sessions (id, scenario_id, scenario_name, last_seen, last_state, measurements)
             VALUES ($1, $2, $3, now(), $4, 1)
             ON CONFLICT (id) DO UPDATE SET last_seen = now(), last_state = EXCLUDED.last_state, measurements = twin.sessions.measurements + 1`,
            [
              s.sessionId,
              s.scenario?.id ?? null,
              s.scenario?.name ?? null,
              s.production?.state ?? null,
            ],
          );
          const hw = s.sensors.find((x) => x.id === 'TT-310');
          await c.query(
            `INSERT INTO twin.measurements (session_id, sim_time, state, stage, batch_id, feed_flow, hold_temp, required_temp, regen_out, buffer_temp, hw_temp, cip_temp, compliant, fdv)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
            [
              s.sessionId,
              s.simTime,
              s.production?.state ?? null,
              s.production?.stage ?? null,
              s.production?.batchId ?? null,
              s.process?.feedFlow ?? null,
              s.process?.holdTemp ?? null,
              s.process?.requiredTemp ?? null,
              s.process?.regenOut ?? null,
              s.process?.bufferTemp ?? null,
              hw ? hw.value : null,
              s.cip?.temp ?? null,
              s.process?.compliant ?? null,
              s.process?.fdv ?? null,
            ],
          );
          const now = Date.now();
          if (
            events.length ||
            now - (this.lastFull.get(s.sessionId) ?? 0) >=
              FULL_SNAPSHOT_EVERY_MS
          ) {
            this.lastFull.set(s.sessionId, now);
            await c.query(
              'INSERT INTO twin.snapshots (session_id, sim_time, data) VALUES ($1, $2, $3)',
              [s.sessionId, s.simTime, JSON.stringify(s)],
            );
            for (const b of s.batches ?? []) {
              await c.query(
                `INSERT INTO twin.batches (session_id, batch_id, updated_at, farm, volume, milkscan, pasteurization, diversions, tank_id, verification, release, stages)
                 VALUES ($1,$2,now(),$3,$4,$5,$6,$7,$8,$9,$10,$11)
                 ON CONFLICT (session_id, batch_id) DO UPDATE SET updated_at = now(), milkscan = EXCLUDED.milkscan, pasteurization = EXCLUDED.pasteurization,
                   diversions = EXCLUDED.diversions, tank_id = EXCLUDED.tank_id, verification = EXCLUDED.verification, release = EXCLUDED.release, stages = EXCLUDED.stages`,
                [
                  s.sessionId,
                  b.id,
                  b.farm,
                  b.volume,
                  b.milkscan,
                  b.pasteurization,
                  b.diversions,
                  b.tankId,
                  b.verification,
                  b.release,
                  JSON.stringify(b.stages),
                ],
              );
            }
          }
          for (const e of events) {
            await c.query(
              `INSERT INTO twin.events (session_id, event_id, sim_time, clock, level, text, equipment_id)
               VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
              [
                s.sessionId,
                e.id,
                e.t,
                e.clock,
                e.level,
                e.text,
                e.equipmentId ?? null,
              ],
            );
          }
          await c.query('COMMIT');
        } catch (err) {
          broken = err instanceof Error ? err : new Error(String(err));
          await c.query('ROLLBACK').catch(() => undefined);
          throw err;
        } finally {
          // Une connexion en erreur est détruite au lieu d'être remise dans le pool
          c.release(broken);
        }
      })
      .catch((e) => this.fail(e));
  }

  /** Archive les lots d'un scénario terminé (une seule fois par lot), après les écritures déjà en file. */
  archive(s: TwinSnapshot) {
    if (!this.ready || !this.pool) return;
    const pool = this.pool;
    const lots = (s.batches ?? []).filter((b) => b.release !== 'À VENIR');
    this.chain = this.chain
      .then(async () => {
        for (const b of lots) {
          await pool.query(
            `INSERT INTO twin.archive (session_id, batch_id, scenario_id, scenario_name, batch, events)
             VALUES ($1, $2, $3, $4, $5, COALESCE((SELECT jsonb_agg(jsonb_build_object('id', e.event_id, 't', e.sim_time, 'clock', e.clock, 'level', e.level, 'text', e.text, 'equipmentId', e.equipment_id) ORDER BY e.event_id)
          FROM twin.events e WHERE e.session_id = $1), '[]'::jsonb))
             ON CONFLICT DO NOTHING`,
            [
              s.sessionId,
              b.id,
              s.scenario?.id ?? null,
              s.scenario?.name ?? null,
              JSON.stringify(b),
            ],
          );
        }
      })
      .catch((e) => this.fail(e));
  }

  archived(limit = 50) {
    return this.q<TwinArchiveEntry>(
      `SELECT session_id AS "sessionId", batch_id AS "batchId", archived_at AS "archivedAt", scenario_id AS "scenarioId",
              scenario_name AS "scenarioName", batch, events
       FROM twin.archive ORDER BY archived_at DESC, batch_id LIMIT $1`,
      [limit],
    );
  }

  /** Attend la fin des écritures en cours (tests). */
  flush() {
    return this.chain;
  }

  private async q<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.ready || !this.pool) return [];
    try {
      return (await this.pool.query(sql, params)).rows as T[];
    } catch (e) {
      this.fail(e);
      return [];
    }
  }

  sessions(limit = 20) {
    return this.q(
      `SELECT id, scenario_id AS "scenarioId", scenario_name AS "scenarioName", started_at AS "startedAt", last_seen AS "lastSeen",
              last_state AS "lastState", measurements,
              (SELECT count(*)::int FROM twin.events e WHERE e.session_id = s.id) AS events,
              (SELECT count(*)::int FROM twin.batches b WHERE b.session_id = s.id AND b.release = 'LIBÉRÉ') AS released
       FROM twin.sessions s ORDER BY last_seen DESC LIMIT $1`,
      [limit],
    );
  }

  async latestSessionId(): Promise<string | null> {
    const r = await this.q<{ id: string }>(
      'SELECT id FROM twin.sessions ORDER BY last_seen DESC LIMIT 1',
    );
    return r[0]?.id ?? null;
  }

  async latestSnapshot(): Promise<{
    snapshot: TwinSnapshot;
    receivedAt: string;
  } | null> {
    const r = await this.q<{ data: TwinSnapshot; received_at: Date }>(
      'SELECT data, received_at FROM twin.snapshots ORDER BY id DESC LIMIT 1',
    );
    return r[0]
      ? { snapshot: r[0].data, receivedAt: r[0].received_at.toISOString() }
      : null;
  }

  history(sessionId: string, limit = 600) {
    return this.q<TwinHistoryPoint>(
      `SELECT * FROM (
         SELECT received_at AS "sentAt", sim_time AS "simTime", state, feed_flow AS "feedFlow", hold_temp AS "holdTemp",
                required_temp AS "requiredTemp", regen_out AS "regenOut", buffer_temp AS "bufferTemp", hw_temp AS "hwTemp", cip_temp AS "cipTemp"
         FROM twin.measurements WHERE session_id = $1 ORDER BY id DESC LIMIT $2) h
       ORDER BY "simTime", "sentAt"`,
      [sessionId, limit],
    );
  }

  events(sessionId: string, limit = 200) {
    return this.q<TwinEvent>(
      `SELECT * FROM (
         SELECT event_id AS id, sim_time AS t, clock, level, text, equipment_id AS "equipmentId"
         FROM twin.events WHERE session_id = $1 ORDER BY event_id DESC LIMIT $2) e
       ORDER BY id`,
      [sessionId, limit],
    );
  }

  batches(limit = 100, sessionId?: string) {
    return this.q(
      `SELECT b.session_id AS "sessionId", s.scenario_name AS "scenarioName", b.batch_id AS id, b.farm, b.volume, b.milkscan, b.pasteurization,
              b.diversions, b.tank_id AS "tankId", b.verification, b.release, b.stages, b.updated_at AS "updatedAt"
       FROM twin.batches b JOIN twin.sessions s ON s.id = b.session_id
       WHERE ($2::text IS NULL OR b.session_id = $2) AND b.release <> 'À VENIR'
       ORDER BY b.updated_at DESC LIMIT $1`,
      [limit, sessionId ?? null],
    );
  }

  sensorHistory(sessionId: string, sensorId: string, limit = 720) {
    return this.q<{
      receivedAt: Date;
      simTime: number;
      value: number;
      inAlarm: boolean;
    }>(
      `SELECT * FROM (
         SELECT sn.received_at AS "receivedAt", sn.sim_time AS "simTime", (x->>'value')::float AS value, (x->>'inAlarm')::boolean AS "inAlarm"
         FROM twin.snapshots sn, jsonb_array_elements(sn.data->'sensors') x
         WHERE sn.session_id = $1 AND x->>'id' = $2
         ORDER BY sn.id DESC LIMIT $3) h
       ORDER BY "simTime"`,
      [sessionId, sensorId, limit],
    );
  }

  async counts() {
    const r = await this.q<{
      sessions: number;
      measurements: number;
      snapshots: number;
      events: number;
      batches: number;
    }>(
      `SELECT (SELECT count(*)::int FROM twin.sessions) AS sessions, (SELECT count(*)::int FROM twin.measurements) AS measurements,
              (SELECT count(*)::int FROM twin.snapshots) AS snapshots, (SELECT count(*)::int FROM twin.events) AS events,
              (SELECT count(*)::int FROM twin.batches) AS batches`,
    );
    return r[0] ?? null;
  }

  async clear() {
    await this.q('TRUNCATE twin.sessions CASCADE');
  }
}
