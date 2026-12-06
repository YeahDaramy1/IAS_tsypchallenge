import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Pool } from 'pg';
import { DEFAULT_DATABASE_URL } from '../twin/twin.repository';
import type {
  Evaluation,
  ManualEvent,
  ProductionStart,
  Reading,
  Sample,
  SamplePoint,
  Source,
  StoredEvent,
} from './platform.types';

/**
 * Platform store (PostgreSQL schema `platform`, memory fallback when the database is off).
 *  - events            event store: one row per record, key (device_id, seq), event_time + received_at, source
 *  - timeseries        one row per numeric signal value, with source, asset_tag and quality status
 *  - samples/readings  raw-milk samples measured at reception
 *  - evaluations       ESP32 evaluations (decision + local routing)
 *  - production_starts one per sample (UNIQUE sample_id)
 *  - manual_events     operator events with reminders
 *  - lot_links         genealogy: sample → production start → simulation/plant lot
 */
const SCHEMA = `
CREATE SCHEMA IF NOT EXISTS platform;
CREATE TABLE IF NOT EXISTS platform.events (
  device_id text NOT NULL, seq bigint NOT NULL, source text NOT NULL, type text NOT NULL,
  asset_tag text, event_time timestamptz, received_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL, reasons jsonb NOT NULL DEFAULT '[]', sample_id text,
  payload jsonb, payload_hash text NOT NULL,
  PRIMARY KEY (device_id, seq)
);
CREATE INDEX IF NOT EXISTS platform_events_asset_time ON platform.events (asset_tag, event_time);
CREATE INDEX IF NOT EXISTS platform_events_received ON platform.events (received_at DESC);
CREATE TABLE IF NOT EXISTS platform.timeseries (
  id bigserial PRIMARY KEY, source text NOT NULL, asset_tag text NOT NULL, signal text NOT NULL,
  event_time timestamptz NOT NULL, value double precision, unit text NOT NULL, status text NOT NULL,
  device_id text NOT NULL, seq bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS platform_ts_asset_signal_time ON platform.timeseries (asset_tag, signal, event_time);
CREATE TABLE IF NOT EXISTS platform.samples (
  sample_id text PRIMARY KEY, source text NOT NULL, device_id text NOT NULL, asset_tag text NOT NULL,
  tanker_id text, event_time timestamptz NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS platform.readings (
  id bigserial PRIMARY KEY, sample_id text NOT NULL REFERENCES platform.samples(sample_id) ON DELETE CASCADE,
  seq bigint NOT NULL, quantity text NOT NULL, value double precision, unit text NOT NULL, status text NOT NULL
);
CREATE TABLE IF NOT EXISTS platform.evaluations (
  evaluation_id text PRIMARY KEY, sample_id text NOT NULL REFERENCES platform.samples(sample_id) ON DELETE CASCADE,
  source text NOT NULL, device_id text NOT NULL, seq bigint NOT NULL, event_time timestamptz NOT NULL,
  decision text NOT NULL, route text NOT NULL, model text NOT NULL, score double precision
);
CREATE TABLE IF NOT EXISTS platform.production_starts (
  start_event_id text PRIMARY KEY, sample_id text NOT NULL UNIQUE REFERENCES platform.samples(sample_id) ON DELETE CASCADE,
  evaluation_id text NOT NULL, source text NOT NULL, device_id text NOT NULL, status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), delivered_at timestamptz, received_at timestamptz, started_at timestamptz,
  sim_session_id text, lot_id text, detail text, deliveries integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS platform.manual_events (
  id text PRIMARY KEY, kind text NOT NULL, asset_tag text NOT NULL, event_time timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(), author text NOT NULL, note text, duration_min double precision,
  reminder_hours double precision, lot_id text
);
CREATE INDEX IF NOT EXISTS platform_manual_asset_time ON platform.manual_events (asset_tag, event_time);
CREATE TABLE IF NOT EXISTS platform.triggers (
  name text PRIMARY KEY, device_id text NOT NULL, fired_at timestamptz NOT NULL DEFAULT now(), payload jsonb
);
`;

const iso = (d: Date | string | null | undefined) =>
  d === null || d === undefined ? null : new Date(d).toISOString();
type Row = Record<string, unknown>;

export interface EventFilter {
  assetTags?: string[];
  sources?: Source[];
  types?: string[];
  statuses?: string[];
  from?: string;
  to?: string;
  limit?: number;
}

const START_COLS: Record<string, string> = {
  status: 'status',
  deliveredAt: 'delivered_at',
  receivedAt: 'received_at',
  startedAt: 'started_at',
  simSessionId: 'sim_session_id',
  lotId: 'lot_id',
  detail: 'detail',
  deliveries: 'deliveries',
};

@Injectable()
export class PlatformStore implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('PlatformStore');
  private pool: Pool | null = null;
  private m = {
    events: new Map<string, StoredEvent>(),
    series: [] as SamplePoint[],
    samples: new Map<string, Sample>(),
    evals: new Map<string, Evaluation>(),
    starts: new Map<string, ProductionStart>(),
    manual: new Map<string, ManualEvent>(),
    triggers: new Map<
      string,
      { deviceId: string; firedAt: string; payload: unknown }
    >(),
  };

  get storage(): 'postgres' | 'memory' {
    return this.pool ? 'postgres' : 'memory';
  }
  /** Raw pool, for read-only joins with the twin tables (null in memory mode). */
  get db(): Pool | null {
    return this.pool;
  }

  async onModuleInit() {
    const url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
    if (!url) return;
    const pool = new Pool({
      connectionString: url,
      max: 6,
      connectionTimeoutMillis: 3000,
    });
    pool.on('error', (e) => this.logger.warn(`PostgreSQL : ${e.message}`));
    try {
      await pool.query(SCHEMA);
      this.pool = pool;
      this.logger.log('Plateforme : PostgreSQL (schéma platform).');
    } catch (e) {
      await pool.end().catch(() => undefined);
      this.logger.warn(
        `PostgreSQL indisponible (${(e as Error).message}) : plateforme en mémoire.`,
      );
    }
  }

  async onModuleDestroy() {
    await this.pool?.end().catch(() => undefined);
  }

  /* ───── one-time triggers ───── */

  /**
   * Records a trigger the first time only (e.g. the ESP32's first "power on").
   * fired: true when this call recorded it; false when it had already fired (firedAt = the first time).
   */
  async claimTrigger(
    name: string,
    deviceId: string,
    payload: unknown,
  ): Promise<{ fired: boolean; firedAt: string }> {
    if (!this.pool) {
      const old = this.m.triggers.get(name);
      if (old) return { fired: false, firedAt: old.firedAt };
      const firedAt = new Date().toISOString();
      this.m.triggers.set(name, { deviceId, firedAt, payload });
      return { fired: true, firedAt };
    }
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO platform.triggers (name, device_id, payload) VALUES ($1, $2, $3)
       ON CONFLICT (name) DO NOTHING RETURNING fired_at`,
      [name, deviceId, JSON.stringify(payload)],
    );
    if (rows[0])
      return { fired: true, firedAt: iso(rows[0].fired_at as Date)! };
    const old = await this.pool.query<Row>(
      'SELECT fired_at FROM platform.triggers WHERE name = $1',
      [name],
    );
    return { fired: false, firedAt: iso(old.rows[0]?.fired_at as Date)! };
  }

  /* ───── event store ───── */

  private toEvent = (r: Row): StoredEvent => ({
    source: r.source as Source,
    deviceId: r.device_id as string,
    seq: Number(r.seq),
    type: r.type as string,
    assetTag: (r.asset_tag as string) ?? null,
    eventTime: iso(r.event_time as Date),
    receivedAt: iso(r.received_at as Date)!,
    status: r.status as StoredEvent['status'],
    reasons: (r.reasons as string[]) ?? [],
    sampleId: (r.sample_id as string) ?? null,
    payload: r.payload,
    payloadHash: r.payload_hash as string,
  });

  async getEvent(deviceId: string, seq: number): Promise<StoredEvent | null> {
    if (!this.pool) return this.m.events.get(`${deviceId}/${seq}`) ?? null;
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM platform.events WHERE device_id = $1 AND seq = $2',
      [deviceId, seq],
    );
    return rows[0] ? this.toEvent(rows[0]) : null;
  }

  /** false = (device_id, seq) already stored: the database-level duplicate guard. */
  async insertEvent(e: StoredEvent): Promise<boolean> {
    if (!this.pool) {
      const k = `${e.deviceId}/${e.seq}`;
      if (this.m.events.has(k)) return false;
      this.m.events.set(k, e);
      return true;
    }
    const r = await this.pool.query(
      `INSERT INTO platform.events (device_id, seq, source, type, asset_tag, event_time, received_at, status, reasons, sample_id, payload, payload_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`,
      [
        e.deviceId,
        e.seq,
        e.source,
        e.type,
        e.assetTag,
        e.eventTime,
        e.receivedAt,
        e.status,
        JSON.stringify(e.reasons),
        e.sampleId,
        JSON.stringify(e.payload ?? null),
        e.payloadHash,
      ],
    );
    return r.rowCount === 1;
  }

  async listEvents(f: EventFilter): Promise<StoredEvent[]> {
    const limit = Math.min(f.limit ?? 200, 1000);
    if (!this.pool)
      return [...this.m.events.values()]
        .filter(
          (e) =>
            (!f.assetTags ||
              (e.assetTag && f.assetTags.includes(e.assetTag))) &&
            (!f.sources || f.sources.includes(e.source)) &&
            (!f.types || f.types.includes(e.type)) &&
            (!f.statuses || f.statuses.includes(e.status)),
        )
        .filter(
          (e) =>
            (!f.from || (e.eventTime ?? e.receivedAt) >= f.from) &&
            (!f.to || (e.eventTime ?? e.receivedAt) <= f.to),
        )
        .sort((a, b) =>
          (b.eventTime ?? b.receivedAt).localeCompare(
            a.eventTime ?? a.receivedAt,
          ),
        )
        .slice(0, limit);
    const where: string[] = [];
    const args: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      args.push(v);
      where.push(sql.replace('?', `$${args.length}`));
    };
    if (f.assetTags) add('asset_tag = ANY(?)', f.assetTags);
    if (f.sources) add('source = ANY(?)', f.sources);
    if (f.types) add('type = ANY(?)', f.types);
    if (f.statuses) add('status = ANY(?)', f.statuses);
    if (f.from) add('COALESCE(event_time, received_at) >= ?', f.from);
    if (f.to) add('COALESCE(event_time, received_at) <= ?', f.to);
    args.push(limit);
    const { rows } = await this.pool.query<Row>(
      `SELECT * FROM platform.events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY COALESCE(event_time, received_at) DESC LIMIT $${args.length}`,
      args,
    );
    return rows.map(this.toEvent);
  }

  async countEvents(): Promise<Record<string, number>> {
    if (!this.pool) {
      const c: Record<string, number> = {};
      for (const e of this.m.events.values())
        c[`${e.source}:${e.status}`] = (c[`${e.source}:${e.status}`] ?? 0) + 1;
      return c;
    }
    const { rows } = await this.pool.query<{ k: string; n: string }>(
      "SELECT source || ':' || status AS k, count(*) AS n FROM platform.events GROUP BY 1",
    );
    return Object.fromEntries(rows.map((r) => [r.k, Number(r.n)]));
  }

  /* ───── time series ───── */

  async insertSeries(points: SamplePoint[]) {
    if (!points.length) return;
    if (!this.pool) return void this.m.series.push(...points);
    const vals: unknown[] = [];
    const rows = points.map((p, i) => {
      vals.push(
        p.source,
        p.assetTag,
        p.signal,
        p.eventTime,
        p.value,
        p.unit,
        p.status,
        p.deviceId,
        p.seq,
      );
      return `(${Array.from({ length: 9 }, (_, k) => `$${i * 9 + k + 1}`).join(',')})`;
    });
    await this.pool.query(
      `INSERT INTO platform.timeseries (source, asset_tag, signal, event_time, value, unit, status, device_id, seq) VALUES ${rows.join(',')}`,
      vals,
    );
  }

  async listSeries(f: {
    assetTag: string;
    signal?: string;
    sources?: Source[];
    from?: string;
    to?: string;
    limit?: number;
  }): Promise<SamplePoint[]> {
    const limit = Math.min(f.limit ?? 2000, 10000);
    if (!this.pool)
      return this.m.series
        .filter(
          (p) =>
            p.assetTag === f.assetTag &&
            (!f.signal || p.signal === f.signal) &&
            (!f.sources || f.sources.includes(p.source)) &&
            (!f.from || p.eventTime >= f.from) &&
            (!f.to || p.eventTime <= f.to),
        )
        .sort((a, b) => a.eventTime.localeCompare(b.eventTime))
        .slice(-limit);
    const { rows } = await this.pool.query<Row>(
      `SELECT * FROM (SELECT * FROM platform.timeseries WHERE asset_tag = $1 AND ($2::text IS NULL OR signal = $2) AND ($3::text[] IS NULL OR source = ANY($3))
         AND ($4::timestamptz IS NULL OR event_time >= $4) AND ($5::timestamptz IS NULL OR event_time <= $5) ORDER BY event_time DESC LIMIT $6) t ORDER BY event_time`,
      [
        f.assetTag,
        f.signal ?? null,
        f.sources ?? null,
        f.from ?? null,
        f.to ?? null,
        limit,
      ],
    );
    return rows.map((r) => ({
      source: r.source as Source,
      assetTag: r.asset_tag as string,
      signal: r.signal as string,
      eventTime: iso(r.event_time as Date)!,
      value: (r.value as number | null) ?? null,
      unit: r.unit as string,
      status: r.status as SamplePoint['status'],
      deviceId: r.device_id as string,
      seq: Number(r.seq),
    }));
  }

  /* ───── samples & evaluations ───── */

  async getSample(sampleId: string): Promise<Sample | null> {
    if (!this.pool) return this.m.samples.get(sampleId) ?? null;
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM platform.samples WHERE sample_id = $1',
      [sampleId],
    );
    if (!rows[0]) return null;
    const rd = await this.pool.query<Row>(
      'SELECT * FROM platform.readings WHERE sample_id = $1 ORDER BY id',
      [sampleId],
    );
    const readings = rd.rows.map((r) => ({
      seq: Number(r.seq),
      quantity: r.quantity as Reading['quantity'],
      value: (r.value as number | null) ?? null,
      unit: r.unit as string,
      status: r.status as Reading['status'],
    }));
    const s = rows[0];
    return {
      sampleId: s.sample_id as string,
      source: s.source as Source,
      deviceId: s.device_id as string,
      assetTag: s.asset_tag as string,
      tankerId: (s.tanker_id as string) ?? null,
      eventTime: iso(s.event_time as Date)!,
      status: s.status as Sample['status'],
      readings,
      measurementSeqs: [...new Set(readings.map((r) => r.seq))],
    };
  }

  async addMeasurement(
    s: Omit<Sample, 'readings' | 'measurementSeqs'>,
    seq: number,
    readings: Reading[],
  ) {
    if (!this.pool) {
      const cur = this.m.samples.get(s.sampleId) ?? {
        ...s,
        readings: [],
        measurementSeqs: [],
      };
      cur.readings.push(...readings.map((r) => ({ ...r, seq })));
      cur.measurementSeqs.push(seq);
      cur.status = s.status;
      this.m.samples.set(s.sampleId, cur);
      return;
    }
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(
        `INSERT INTO platform.samples (sample_id, source, device_id, asset_tag, tanker_id, event_time, status) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (sample_id) DO UPDATE SET status = EXCLUDED.status`,
        [
          s.sampleId,
          s.source,
          s.deviceId,
          s.assetTag,
          s.tankerId,
          s.eventTime,
          s.status,
        ],
      );
      for (const r of readings)
        await c.query(
          'INSERT INTO platform.readings (sample_id, seq, quantity, value, unit, status) VALUES ($1,$2,$3,$4,$5,$6)',
          [s.sampleId, seq, r.quantity, r.value, r.unit, r.status ?? 'valid'],
        );
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  }

  async recentSamples(limit: number) {
    const ids = this.pool
      ? (
          await this.pool.query<Row>(
            'SELECT sample_id FROM platform.samples ORDER BY created_at DESC LIMIT $1',
            [limit],
          )
        ).rows.map((r) => r.sample_id as string)
      : [...this.m.samples.values()]
          .sort((a, b) => b.eventTime.localeCompare(a.eventTime))
          .slice(0, limit)
          .map((s) => s.sampleId);
    const out: (Sample & { evaluations: Evaluation[] })[] = [];
    for (const id of ids) {
      const s = await this.getSample(id);
      if (s) out.push({ ...s, evaluations: await this.evaluationsOf(id) });
    }
    return out;
  }

  private toEval = (r: Row): Evaluation => ({
    evaluationId: r.evaluation_id as string,
    sampleId: r.sample_id as string,
    source: r.source as Source,
    deviceId: r.device_id as string,
    seq: Number(r.seq),
    eventTime: iso(r.event_time as Date)!,
    decision: r.decision as Evaluation['decision'],
    route: r.route as Evaluation['route'],
    model: r.model as string,
    score: (r.score as number | null) ?? null,
  });

  async getEvaluation(id: string) {
    if (!this.pool) return this.m.evals.get(id) ?? null;
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM platform.evaluations WHERE evaluation_id = $1',
      [id],
    );
    return rows[0] ? this.toEval(rows[0]) : null;
  }

  async evaluationsOf(sampleId: string) {
    if (!this.pool)
      return [...this.m.evals.values()].filter((e) => e.sampleId === sampleId);
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM platform.evaluations WHERE sample_id = $1 ORDER BY event_time',
      [sampleId],
    );
    return rows.map(this.toEval);
  }

  async saveEvaluation(e: Evaluation) {
    if (!this.pool) {
      if (this.m.evals.has(e.evaluationId)) return false;
      this.m.evals.set(e.evaluationId, e);
      return true;
    }
    const r = await this.pool.query(
      `INSERT INTO platform.evaluations (evaluation_id, sample_id, source, device_id, seq, event_time, decision, route, model, score)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
      [
        e.evaluationId,
        e.sampleId,
        e.source,
        e.deviceId,
        e.seq,
        e.eventTime,
        e.decision,
        e.route,
        e.model,
        e.score,
      ],
    );
    return r.rowCount === 1;
  }

  /* ───── production starts ───── */

  private toStart = (r: Row): ProductionStart => ({
    startEventId: r.start_event_id as string,
    sampleId: r.sample_id as string,
    evaluationId: r.evaluation_id as string,
    source: r.source as Source,
    deviceId: r.device_id as string,
    status: r.status as ProductionStart['status'],
    createdAt: iso(r.created_at as Date)!,
    deliveredAt: iso(r.delivered_at as Date),
    receivedAt: iso(r.received_at as Date),
    startedAt: iso(r.started_at as Date),
    simSessionId: (r.sim_session_id as string) ?? null,
    lotId: (r.lot_id as string) ?? null,
    detail: (r.detail as string) ?? null,
    deliveries: Number(r.deliveries),
  });

  async createStartIfAbsent(
    s: Pick<
      ProductionStart,
      'startEventId' | 'sampleId' | 'evaluationId' | 'source' | 'deviceId'
    >,
  ) {
    if (!this.pool) {
      const ex = [...this.m.starts.values()].find(
        (x) => x.sampleId === s.sampleId,
      );
      if (ex) return { start: ex, created: false };
      const start: ProductionStart = {
        ...s,
        status: 'pending',
        createdAt: new Date().toISOString(),
        deliveredAt: null,
        receivedAt: null,
        startedAt: null,
        simSessionId: null,
        lotId: null,
        detail: null,
        deliveries: 0,
      };
      this.m.starts.set(s.startEventId, start);
      return { start, created: true };
    }
    const ins = await this.pool.query<Row>(
      `INSERT INTO platform.production_starts (start_event_id, sample_id, evaluation_id, source, device_id, status) VALUES ($1,$2,$3,$4,$5,'pending')
       ON CONFLICT DO NOTHING RETURNING *`,
      [s.startEventId, s.sampleId, s.evaluationId, s.source, s.deviceId],
    );
    if (ins.rows[0]) return { start: this.toStart(ins.rows[0]), created: true };
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM platform.production_starts WHERE sample_id = $1',
      [s.sampleId],
    );
    return { start: this.toStart(rows[0]), created: false };
  }

  async getStart(id: string) {
    if (!this.pool) return this.m.starts.get(id) ?? null;
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM platform.production_starts WHERE start_event_id = $1',
      [id],
    );
    return rows[0] ? this.toStart(rows[0]) : null;
  }

  async startsByLot(lotId: string) {
    if (!this.pool)
      return [...this.m.starts.values()].filter((s) => s.lotId === lotId);
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM platform.production_starts WHERE lot_id = $1 ORDER BY created_at',
      [lotId],
    );
    return rows.map(this.toStart);
  }

  async updateStart(id: string, patch: Partial<ProductionStart>) {
    if (!this.pool) {
      const cur = this.m.starts.get(id);
      if (!cur) return null;
      const next = { ...cur, ...patch };
      this.m.starts.set(id, next);
      return next;
    }
    const keys = Object.keys(patch).filter((k) => k in START_COLS);
    if (!keys.length) return this.getStart(id);
    const { rows } = await this.pool.query<Row>(
      `UPDATE platform.production_starts SET ${keys.map((k, i) => `${START_COLS[k]} = $${i + 2}`).join(', ')} WHERE start_event_id = $1 RETURNING *`,
      [id, ...keys.map((k) => (patch as Row)[k])],
    );
    return rows[0] ? this.toStart(rows[0]) : null;
  }

  async listStarts(statuses?: ProductionStart['status'][], limit = 50) {
    if (!this.pool)
      return [...this.m.starts.values()]
        .filter((s) => !statuses || statuses.includes(s.status))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    const { rows } = statuses
      ? await this.pool.query<Row>(
          'SELECT * FROM platform.production_starts WHERE status = ANY($1) ORDER BY created_at DESC LIMIT $2',
          [statuses, limit],
        )
      : await this.pool.query<Row>(
          'SELECT * FROM platform.production_starts ORDER BY created_at DESC LIMIT $1',
          [limit],
        );
    return rows.map(this.toStart);
  }

  /* ───── manual events ───── */

  private toManual = (r: Row): ManualEvent => ({
    id: r.id as string,
    kind: r.kind as ManualEvent['kind'],
    assetTag: r.asset_tag as string,
    eventTime: iso(r.event_time as Date)!,
    recordedAt: iso(r.recorded_at as Date)!,
    author: r.author as string,
    note: (r.note as string) ?? null,
    durationMin: (r.duration_min as number | null) ?? null,
    reminderHours: (r.reminder_hours as number | null) ?? null,
    lotId: (r.lot_id as string) ?? null,
  });

  async insertManual(e: ManualEvent) {
    if (!this.pool) return void this.m.manual.set(e.id, e);
    await this.pool.query(
      `INSERT INTO platform.manual_events (id, kind, asset_tag, event_time, recorded_at, author, note, duration_min, reminder_hours, lot_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        e.id,
        e.kind,
        e.assetTag,
        e.eventTime,
        e.recordedAt,
        e.author,
        e.note,
        e.durationMin,
        e.reminderHours,
        e.lotId,
      ],
    );
  }

  async listManual(f: {
    assetTags?: string[];
    kinds?: string[];
    from?: string;
    to?: string;
    lotId?: string;
    limit?: number;
  }) {
    const limit = Math.min(f.limit ?? 200, 1000);
    if (!this.pool)
      return [...this.m.manual.values()]
        .filter(
          (e) =>
            (!f.assetTags || f.assetTags.includes(e.assetTag)) &&
            (!f.kinds || f.kinds.includes(e.kind)) &&
            (!f.lotId || e.lotId === f.lotId) &&
            (!f.from || e.eventTime >= f.from) &&
            (!f.to || e.eventTime <= f.to),
        )
        .sort((a, b) => b.eventTime.localeCompare(a.eventTime))
        .slice(0, limit);
    const { rows } = await this.pool.query<Row>(
      `SELECT * FROM platform.manual_events WHERE ($1::text[] IS NULL OR asset_tag = ANY($1)) AND ($2::text[] IS NULL OR kind = ANY($2))
         AND ($3::timestamptz IS NULL OR event_time >= $3) AND ($4::timestamptz IS NULL OR event_time <= $4) AND ($5::text IS NULL OR lot_id = $5)
       ORDER BY event_time DESC LIMIT $6`,
      [
        f.assetTags ?? null,
        f.kinds ?? null,
        f.from ?? null,
        f.to ?? null,
        f.lotId ?? null,
        limit,
      ],
    );
    return rows.map(this.toManual);
  }
}
