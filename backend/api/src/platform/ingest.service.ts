import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Subject } from 'rxjs';
import type { Device } from './devices';
import { DeviceRegistry } from './devices';
import { PlatformStore } from './platform.store';
import type {
  Ack,
  Envelope,
  EvaluationPayload,
  MeasurementPayload,
  ProductionStart,
  QualityStatus,
  SamplePoint,
  SimulationStatusPayload,
  ScenarioCommand,
  StartCommand,
  StartStatus,
  StoredEvent,
  TagValuePayload,
} from './platform.types';
import { DMZ_TAGS } from './assets';
import { validate } from './validation';

/** Scenario started by the ESP32's first power on: 6 = heat-exchanger E-301 anomaly. */
const POWER_ON_SCENARIO = 6;

const REDELIVER_MS = 10_000;
const NEXT: Record<StartStatus, StartStatus[]> = {
  pending: ['received', 'started', 'failed'],
  delivered: ['received', 'started', 'failed'],
  received: ['started', 'failed'],
  started: [],
  failed: ['received', 'started'],
};

/** Deterministic: one accepted sample ↔ one production-start event. */
export const startEventIdFor = (sampleId: string) => `ps-${sampleId}`;

const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .map(
            (k) =>
              `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`,
          )
          .join(',')}}`
      : JSON.stringify(v);
const hashOf = (env: Partial<Envelope>) =>
  createHash('sha256')
    .update(
      stable({
        type: env.type,
        assetTag: env.assetTag,
        eventTime: env.eventTime,
        payload: env.payload,
      }),
    )
    .digest('hex');

type Handled = {
  status: QualityStatus;
  reasons: string[];
  invalid?: boolean;
  sampleId?: string | null;
  production?: Ack['production'];
  noStart?: string;
  points?: SamplePoint[];
};

/**
 * Single authenticated ingestion pipeline for the three sources:
 *   authenticate → validate (schema, units, timestamps, source, asset) → (device_id, seq) duplicate?
 *   → event store + time series → domain handling → answer
 * Answers: 201 delivered · 409 duplicate (treated as delivered) · 422 invalid (kept, flagged) · 503 retry.
 */
@Injectable()
export class IngestService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('IngestService');
  readonly commands$ = new Subject<StartCommand>();
  /** scenario_start commands for the 3D twin (first ESP32 "power on"). */
  readonly scenarios$ = new Subject<ScenarioCommand>();
  /** Scenario command waiting for a twin page (no page open at the power on): run by the first one to connect. */
  private pendingScenario: ScenarioCommand | null = null;
  readonly changes$ = new Subject<{ at: string }>();
  private locks = new Map<string, Promise<unknown>>();
  private timer: NodeJS.Timeout | null = null;
  private simSubscribers = 0;
  readonly feed: (Ack & {
    at: string;
    source: string;
    type: string;
    assetTag: string | null;
  })[] = [];
  readonly totals = { delivered: 0, duplicate: 0, invalid: 0 };

  constructor(
    readonly store: PlatformStore,
    readonly devices: DeviceRegistry,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.redeliver(), REDELIVER_MS);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * ESP32 "power on": the very first one (ever, kept in the database) starts the heat-exchanger anomaly
   * scenario (scenario 6) in the 3D twin. Later "power on" messages are acknowledged and ignored.
   */
  async powerOn(device: Device): Promise<{
    triggered: boolean;
    firedAt: string;
    command?: ScenarioCommand;
  }> {
    const issuedAt = new Date().toISOString();
    const cmd: ScenarioCommand = {
      type: 'scenario_start',
      commandId: `power-on-${device.deviceId}-${Date.parse(issuedAt)}`,
      scenarioId: POWER_ON_SCENARIO,
      reason: `premier « power on » de l'ESP32 ${device.deviceId}`,
      deviceId: device.deviceId,
      issuedAt,
    };
    const claim = await this.store.claimTrigger(
      'esp32_first_power_on',
      device.deviceId,
      cmd,
    );
    if (!claim.fired) {
      this.logger.log(
        `power on de ${device.deviceId} ignoré : premier power on déjà reçu le ${claim.firedAt}`,
      );
      return { triggered: false, firedAt: claim.firedAt };
    }
    this.logger.log(
      `premier power on de ${device.deviceId} → scénario ${POWER_ON_SCENARIO} lancé dans le jumeau 3D`,
    );
    if (this.simSubscribers > 0) this.scenarios$.next(cmd);
    else this.pendingScenario = cmd; // no 3D twin open: started as soon as one opens
    return { triggered: true, firedAt: claim.firedAt, command: cmd };
  }

  /** Scenario command still waiting for a twin page, handed over once (to the first page that connects). */
  takePendingScenario(): ScenarioCommand | null {
    const c = this.pendingScenario;
    this.pendingScenario = null;
    return c;
  }

  private serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const run = (this.locks.get(key) ?? Promise.resolve()).then(fn, fn);
    this.locks.set(
      key,
      run.catch(() => undefined),
    );
    return run;
  }

  ingest(body: unknown, device: Device): Promise<Ack> {
    return this.serial(device.deviceId, async () => {
      let ack: Ack;
      try {
        ack = await this.process(body, device);
      } catch (e) {
        this.logger.error(`stockage indisponible : ${(e as Error).message}`);
        throw new ServiceUnavailableException(
          'Stockage indisponible : renvoyer le même enregistrement (même seq)',
        );
      }
      const b = (body ?? {}) as Record<string, unknown>;
      this.feed.unshift({
        ...ack,
        at: new Date().toISOString(),
        source: device.source,
        type: typeof b.type === 'string' ? b.type : 'inconnu',
        assetTag: typeof b.assetTag === 'string' ? b.assetTag : null,
      });
      this.feed.length = Math.min(this.feed.length, 60);
      this.totals[ack.outcome]++;
      this.changes$.next({ at: new Date().toISOString() });
      return ack;
    });
  }

  private async process(body: unknown, device: Device): Promise<Ack> {
    const {
      env,
      errors,
      status: quality,
      notes,
    } = validate(body, { deviceId: device.deviceId, source: device.source });
    const seq = Number.isInteger(env.seq) && env.seq >= 0 ? env.seq : null;
    const base = { deviceId: device.deviceId, seq };
    const hash = hashOf(env);

    // Duplicate on (device_id, seq): treated as delivered, never processed twice.
    if (seq !== null) {
      const ex = await this.store.getEvent(device.deviceId, seq);
      if (ex) return this.duplicate(ex, hash);
    }

    const keep = async (
      status: QualityStatus,
      reasons: string[],
      sampleId: string | null,
    ) => {
      if (seq === null) return true; // cannot be keyed: the sender still gets the reasons
      const e: StoredEvent = {
        source: device.source,
        deviceId: device.deviceId,
        seq,
        type: typeof env.type === 'string' ? env.type : 'inconnu',
        assetTag: typeof env.assetTag === 'string' ? env.assetTag : null,
        eventTime:
          typeof env.eventTime === 'string' &&
          Number.isFinite(Date.parse(env.eventTime))
            ? env.eventTime
            : null,
        receivedAt: new Date().toISOString(),
        status,
        reasons,
        sampleId,
        payload: env.payload ?? null,
        payloadHash: hash,
      };
      return this.store.insertEvent(e);
    };

    if (errors.length) {
      await keep('invalid', errors, null);
      return {
        ...base,
        outcome: 'invalid',
        status: 'invalid',
        reasons: errors,
      };
    }

    const h =
      env.type === 'measurement'
        ? await this.onMeasurement(
            env as Envelope<MeasurementPayload>,
            device,
            quality,
          )
        : env.type === 'evaluation'
          ? await this.onEvaluation(env as Envelope<EvaluationPayload>, device)
          : env.type === 'simulation_status'
            ? await this.onSimulationStatus(
                env as Envelope<SimulationStatusPayload>,
              )
            : this.onTagValue(
                env as Envelope<TagValuePayload>,
                device,
                quality,
              );

    const reasons = [...notes, ...h.reasons];
    if (h.invalid) {
      await keep('invalid', reasons, h.sampleId ?? null);
      return { ...base, outcome: 'invalid', status: 'invalid', reasons };
    }
    if (!(await keep(h.status, reasons, h.sampleId ?? null))) {
      const ex = await this.store.getEvent(device.deviceId, seq!);
      return this.duplicate(ex!, hash);
    }
    if (h.points?.length) await this.store.insertSeries(h.points);
    return {
      ...base,
      outcome: 'delivered',
      status: h.status,
      reasons,
      ...(h.production ? { production: h.production } : {}),
      ...(h.noStart ? { noStart: h.noStart } : {}),
    };
  }

  private async duplicate(ex: StoredEvent, hash: string): Promise<Ack> {
    const same = ex.payloadHash === hash;
    const ack: Ack = {
      outcome: 'duplicate',
      deviceId: ex.deviceId,
      seq: ex.seq,
      status: ex.status,
      samePayload: same,
      reasons: [
        same
          ? `déjà reçu le ${ex.receivedAt} : considéré comme livré`
          : `seq ${ex.seq} déjà utilisé le ${ex.receivedAt} avec un contenu différent : non retraité, à vérifier côté appareil`,
      ],
    };
    if (ex.type === 'evaluation' && ex.status === 'valid' && ex.sampleId) {
      const s = await this.store.getStart(startEventIdFor(ex.sampleId));
      if (s)
        ack.production = {
          startEventId: s.startEventId,
          status: s.status,
          created: false,
        };
    }
    return ack;
  }

  /* ───── measurement ───── */

  private async onMeasurement(
    env: Envelope<MeasurementPayload>,
    device: Device,
    quality: QualityStatus,
  ): Promise<Handled> {
    const p = env.payload;
    const ex = await this.store.getSample(p.sampleId);
    if (ex && (ex.deviceId !== device.deviceId || ex.source !== device.source))
      return {
        invalid: true,
        status: 'invalid',
        sampleId: p.sampleId,
        reasons: [
          `payload.sampleId : ${p.sampleId} appartient à ${ex.deviceId} (${ex.source})`,
        ],
      };
    if (ex) {
      const dup = p.readings.filter((r) =>
        ex.readings.some((x) => x.quantity === r.quantity),
      );
      if (dup.length)
        return {
          invalid: true,
          status: 'invalid',
          sampleId: p.sampleId,
          reasons: [
            `payload.readings : ${dup.map((d) => d.quantity).join(', ')} déjà mesuré(s) pour ${p.sampleId}`,
          ],
        };
    }
    // Sample quality = worst of all its measurement records.
    const rank = [
      'valid',
      'incomplete',
      'uncalibrated',
      'sensor_unavailable',
      'acquisition_error',
    ];
    const merged =
      ex && rank.indexOf(ex.status) > rank.indexOf(quality)
        ? ex.status
        : quality;
    const all = [...(ex?.readings ?? []), ...p.readings];
    const stillMissing = ['ph', 'conductivity', 'temperature'].filter(
      (q) => !all.some((r) => r.quantity === q),
    );
    const sampleStatus: QualityStatus =
      merged === 'incomplete' && !stillMissing.length ? 'valid' : merged;
    await this.store.addMeasurement(
      {
        sampleId: p.sampleId,
        source: device.source,
        deviceId: device.deviceId,
        assetTag: env.assetTag,
        tankerId: p.tankerId ?? null,
        eventTime: env.eventTime,
        status: sampleStatus,
      },
      env.seq,
      p.readings,
    );
    const points: SamplePoint[] = p.readings.map((r) => ({
      source: device.source,
      assetTag: env.assetTag,
      signal: r.quantity,
      eventTime: env.eventTime,
      value: r.value,
      unit: r.unit,
      status: r.status ?? 'valid',
      deviceId: device.deviceId,
      seq: env.seq,
    }));
    return { status: quality, sampleId: p.sampleId, reasons: [], points };
  }

  /* ───── evaluation → production_start ───── */

  private async onEvaluation(
    env: Envelope<EvaluationPayload>,
    device: Device,
  ): Promise<Handled> {
    const p = env.payload;
    const reasons: string[] = [];
    const sample = await this.store.getSample(p.sampleId);
    if (!sample)
      return {
        invalid: true,
        status: 'invalid',
        sampleId: p.sampleId,
        reasons: [
          `payload.sampleId : échantillon ${p.sampleId} inconnu (aucune mesure reçue)`,
        ],
      };
    if (sample.deviceId !== device.deviceId || sample.source !== device.source)
      reasons.push(
        `payload.sampleId : ${p.sampleId} mesuré par ${sample.deviceId} (${sample.source}), pas par ${device.deviceId}`,
      );
    if (Date.parse(env.eventTime) < Date.parse(sample.eventTime))
      reasons.push(
        "eventTime : évaluation antérieure à la mesure de l'échantillon",
      );
    for (const s of p.basedOnSeq ?? [])
      if (!sample.measurementSeqs.includes(s))
        reasons.push(
          `payload.basedOnSeq : seq ${s} n'est pas une mesure de ${p.sampleId}`,
        );
    if (await this.store.getEvaluation(p.evaluationId))
      reasons.push(`payload.evaluationId : ${p.evaluationId} déjà utilisé`);
    if (reasons.length)
      return {
        invalid: true,
        status: 'invalid',
        sampleId: p.sampleId,
        reasons,
      };

    await this.store.saveEvaluation({
      evaluationId: p.evaluationId,
      sampleId: p.sampleId,
      source: device.source,
      deviceId: device.deviceId,
      seq: env.seq,
      eventTime: env.eventTime,
      decision: p.decision,
      route: p.route,
      model: p.model,
      score: p.score ?? null,
    });
    if (p.decision !== 'favorable')
      return {
        status: 'valid',
        sampleId: p.sampleId,
        reasons: [],
        noStart:
          'évaluation unfavorable (camion refusé localement) : aucun production_start',
      };
    if (sample.status !== 'valid')
      return {
        status: 'valid',
        sampleId: p.sampleId,
        reasons: [],
        noStart: `échantillon ${p.sampleId} « ${sample.status} » : une évaluation favorable ne suffit pas, aucun production_start`,
      };

    const { start, created } = await this.store.createStartIfAbsent({
      startEventId: startEventIdFor(p.sampleId),
      sampleId: p.sampleId,
      evaluationId: p.evaluationId,
      source: device.source,
      deviceId: device.deviceId,
    });
    if (created) await this.deliver(start);
    const now = await this.store.getStart(start.startEventId);
    return {
      status: 'valid',
      sampleId: p.sampleId,
      reasons: [],
      production: {
        startEventId: start.startEventId,
        status: now?.status ?? start.status,
        created,
      },
      ...(created
        ? {}
        : {
            noStart: `production_start déjà émis pour ${p.sampleId} : pas de second démarrage`,
          }),
    };
  }

  /* ───── simulation acknowledgement ───── */

  private async onSimulationStatus(
    env: Envelope<SimulationStatusPayload>,
  ): Promise<Handled> {
    const p = env.payload;
    const s = await this.store.getStart(p.startEventId);
    if (!s)
      return {
        invalid: true,
        status: 'invalid',
        reasons: [`payload.startEventId : ${p.startEventId} inconnu`],
      };
    if (s.status === p.status)
      return {
        status: 'valid',
        sampleId: s.sampleId,
        reasons: [],
        production: {
          startEventId: s.startEventId,
          status: s.status,
          created: false,
        },
      };
    if (!NEXT[s.status].includes(p.status))
      return {
        invalid: true,
        status: 'invalid',
        sampleId: s.sampleId,
        reasons: [
          `transition ${s.status} → ${p.status} refusée pour ${s.startEventId}`,
        ],
      };
    const patch: Partial<ProductionStart> = {
      status: p.status,
      detail: p.detail ?? null,
    };
    if (p.status === 'received') patch.receivedAt = env.eventTime;
    if (p.status === 'started')
      Object.assign(patch, {
        startedAt: env.eventTime,
        receivedAt: s.receivedAt ?? env.eventTime,
        simSessionId: p.simSessionId ?? null,
        lotId: p.lotId ?? null,
      });
    const n = await this.store.updateStart(s.startEventId, patch);
    this.logger.log(
      `${s.startEventId} : ${s.status} → ${p.status}${p.detail ? ` (${p.detail})` : ''}`,
    );
    return {
      status: 'valid',
      sampleId: s.sampleId,
      reasons: [],
      production: {
        startEventId: s.startEventId,
        status: n?.status ?? p.status,
        created: false,
      },
    };
  }

  /* ───── DMZ industrial tag ───── */

  private onTagValue(
    env: Envelope<TagValuePayload>,
    device: Device,
    quality: QualityStatus,
  ): Handled {
    const p = env.payload;
    const def = DMZ_TAGS[p.tag];
    const points: SamplePoint[] =
      typeof p.value === 'number'
        ? [
            {
              source: device.source,
              assetTag: env.assetTag,
              signal: `${p.tag}:${def.signal}`,
              eventTime: env.eventTime,
              value: p.value,
              unit: p.unit,
              status: quality,
              deviceId: device.deviceId,
              seq: env.seq,
            },
          ]
        : [];
    return { status: quality, reasons: [], points };
  }

  /* ───── command channel ───── */

  private async deliver(s: ProductionStart) {
    if (this.simSubscribers === 0) return;
    this.commands$.next({
      type: 'production_start',
      startEventId: s.startEventId,
      sampleId: s.sampleId,
      evaluationId: s.evaluationId,
      source: s.source,
      issuedAt: new Date().toISOString(),
    });
    await this.store.updateStart(s.startEventId, {
      status: s.status === 'pending' ? 'delivered' : s.status,
      deliveredAt: new Date().toISOString(),
      deliveries: s.deliveries + 1,
    });
    this.changes$.next({ at: new Date().toISOString() });
  }

  async redeliver() {
    if (this.simSubscribers === 0) return;
    const open = await this.store
      .listStarts(['pending', 'delivered'])
      .catch(() => []);
    for (const s of open)
      if (
        s.status === 'pending' ||
        Date.now() - Date.parse(s.deliveredAt ?? '1970-01-01') >= REDELIVER_MS
      )
        await this.deliver(s);
  }

  simConnected() {
    this.simSubscribers++;
    setTimeout(() => void this.redeliver(), 300);
  }
  simDisconnected() {
    this.simSubscribers = Math.max(0, this.simSubscribers - 1);
  }
  get simulationOnline() {
    return this.simSubscribers > 0;
  }
}
