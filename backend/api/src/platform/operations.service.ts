import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  ASSETS,
  assetOf,
  getAsset,
  isAssetTag,
  relationOf,
  type Relation,
} from './assets';
import { PlatformStore } from './platform.store';
import {
  MANUAL_KINDS,
  type ManualEvent,
  type ManualKind,
  type Source,
} from './platform.types';
import { MANUAL_MAX_AGE_MS, time } from './validation';

export const MANUAL_LABEL: Record<ManualKind, string> = {
  filter_change: 'Changement de filtre',
  reel_change: 'Changement de bobine',
  product_change: 'Changement de produit',
  micro_stop: 'Micro-arrêt',
  other: 'Autre intervention',
};

/* ═══════════ manual events & reminders ═══════════ */

@Injectable()
export class ManualEventsService {
  constructor(private readonly store: PlatformStore) {}

  async create(body: unknown, author: string): Promise<ManualEvent> {
    const b = (body ?? {}) as Record<string, unknown>;
    const errors: string[] = [];
    if (!MANUAL_KINDS.includes(b.kind as ManualKind))
      errors.push(`kind : ${MANUAL_KINDS.join(', ')} attendu`);
    if (!isAssetTag(b.assetTag))
      errors.push(`assetTag : équipement absent du registre`);
    time(b.eventTime, 'eventTime', errors, Date.now(), MANUAL_MAX_AGE_MS);
    const num = (v: unknown, f: string, max: number) => {
      if (v === undefined || v === null || v === '') return null;
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > max)
        errors.push(`${f} : nombre > 0 (≤ ${max}) attendu`);
      return typeof v === 'number' ? v : null;
    };
    const durationMin = num(b.durationMin, 'durationMin', 24 * 60);
    const reminderHours = num(b.reminderHours, 'reminderHours', 24 * 365);
    if (b.kind === 'micro_stop' && durationMin === null)
      errors.push('durationMin : durée obligatoire pour un micro-arrêt');
    if (
      b.note !== undefined &&
      b.note !== null &&
      (typeof b.note !== 'string' || b.note.length > 500)
    )
      errors.push('note : texte ≤ 500 caractères');
    if (
      b.lotId !== undefined &&
      b.lotId !== null &&
      (typeof b.lotId !== 'string' || !/^[A-Za-z0-9._:-]{1,80}$/.test(b.lotId))
    )
      errors.push('lotId : identifiant invalide');
    if (errors.length) throw new BadRequestException(errors);
    const e: ManualEvent = {
      id: randomUUID(),
      kind: b.kind as ManualKind,
      assetTag: b.assetTag as string,
      eventTime: b.eventTime as string,
      recordedAt: new Date().toISOString(),
      author,
      note: (b.note as string) || null,
      durationMin,
      reminderHours,
      lotId: (b.lotId as string) || null,
    };
    await this.store.insertManual(e);
    return e;
  }

  list(q: {
    assetTag?: string;
    kind?: string;
    from?: string;
    to?: string;
    lotId?: string;
  }) {
    return this.store.listManual({
      assetTags: q.assetTag ? [q.assetTag] : undefined,
      kinds: q.kind ? [q.kind] : undefined,
      from: q.from,
      to: q.to,
      lotId: q.lotId,
    });
  }

  /**
   * Reminders: for each (asset, kind) whose last event carries a reminder interval, the next
   * due date is eventTime + reminderHours. "due_soon" = within 10 % of the interval (≥ 1 h).
   */
  async reminders(now = Date.now()) {
    const events = await this.store.listManual({ limit: 1000 });
    const last = new Map<string, ManualEvent>();
    for (const e of events)
      if (e.reminderHours && !last.has(`${e.assetTag}/${e.kind}`))
        last.set(`${e.assetTag}/${e.kind}`, e);
    return [...last.values()]
      .map((e) => {
        const due = Date.parse(e.eventTime) + e.reminderHours! * 3600_000;
        const margin = Math.max(3600_000, e.reminderHours! * 360_000);
        return {
          assetTag: e.assetTag,
          assetName: getAsset(e.assetTag)?.name ?? e.assetTag,
          kind: e.kind,
          label: MANUAL_LABEL[e.kind],
          lastAt: e.eventTime,
          lastBy: e.author,
          dueAt: new Date(due).toISOString(),
          state: due < now ? 'overdue' : due - now < margin ? 'due_soon' : 'ok',
          hoursLeft: Math.round(((due - now) / 3600_000) * 10) / 10,
        };
      })
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }
}

/* ═══════════ lot genealogy ═══════════ */

/** Text of a database field (numbers and strings only; anything else is shown as a dash). */
const txt = (v: unknown, dash = '—') =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : dash;

@Injectable()
export class GenealogyService {
  constructor(private readonly store: PlatformStore) {}

  /** Lots known to the platform: from production starts (IoT) and from the twin's lot history. */
  async lots(limit = 40) {
    const starts = (await this.store.listStarts(undefined, 200)).filter(
      (s) => s.lotId,
    );
    const rows: {
      lotId: string;
      sessionId: string | null;
      source: Source;
      startEventId: string | null;
      sampleId: string | null;
      release: string | null;
      tankId: string | null;
      updatedAt: string | null;
    }[] = starts.map((s) => ({
      lotId: s.lotId!,
      sessionId: s.simSessionId,
      source: s.source,
      startEventId: s.startEventId,
      sampleId: s.sampleId,
      release: null,
      tankId: null,
      updatedAt: s.startedAt,
    }));
    const db = this.store.db;
    if (db) {
      const { rows: tb } = await db
        .query<{
          batch_id: string;
          session_id: string;
          release: string;
          tank_id: string | null;
          updated_at: Date;
        }>(
          'SELECT batch_id, session_id, release, tank_id, updated_at FROM twin.batches ORDER BY updated_at DESC LIMIT $1',
          [limit],
        )
        .catch(() => ({ rows: [] as never[] }));
      for (const b of tb) {
        const hit = rows.find(
          (r) => r.lotId === b.batch_id && r.sessionId === b.session_id,
        );
        if (hit)
          Object.assign(hit, {
            release: b.release,
            tankId: b.tank_id,
            updatedAt: b.updated_at.toISOString(),
          });
        else
          rows.push({
            lotId: b.batch_id,
            sessionId: b.session_id,
            source: 'simulation_3d',
            startEventId: null,
            sampleId: null,
            release: b.release,
            tankId: b.tank_id,
            updatedAt: b.updated_at.toISOString(),
          });
      }
    }
    return rows
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
      .slice(0, limit);
  }

  /**
   * Genealogy of one lot: tanker → reception sample (readings, quality) → evaluation (decision,
   * local route) → production_start (lifecycle) → lot in the simulation/plant → storage tank → release,
   * plus manual events tied to the lot. `session` disambiguates lots reused across simulation runs.
   */
  async genealogy(lotId: string, session?: string) {
    const starts = (await this.store.startsByLot(lotId)).filter(
      (s) => !session || s.simSessionId === session,
    );
    const start = starts[starts.length - 1] ?? null;
    const sessionId = session ?? start?.simSessionId ?? null;
    const sample = start ? await this.store.getSample(start.sampleId) : null;
    const evaluations = start
      ? await this.store.evaluationsOf(start.sampleId)
      : [];
    let batch: Record<string, unknown> | null = null;
    const db = this.store.db;
    if (db) {
      const { rows } = await db
        .query<Record<string, unknown>>(
          `SELECT * FROM twin.batches WHERE batch_id = $1 ${sessionId ? 'AND session_id = $2' : ''} ORDER BY updated_at DESC LIMIT 1`,
          sessionId ? [lotId, sessionId] : [lotId],
        )
        .catch(() => ({ rows: [] }));
      batch = rows[0] ?? null;
    }
    if (!start && !batch) throw new NotFoundException(`lot ${lotId} inconnu`);
    const manual = await this.store.listManual({ lotId });
    const missing: string[] = [];
    if (!start)
      missing.push(
        'aucun production_start IoT : décision prise à la main dans la simulation',
      );
    if (!batch)
      missing.push(
        db
          ? "lot absent de l'historique du jumeau"
          : 'historique du jumeau indisponible (base hors ligne)',
      );

    const nodes = [
      sample && {
        kind: 'tanker',
        id: sample.tankerId ?? '—',
        label: 'Camion-citerne',
        assetTag: 'TRK-101',
        source: sample.source,
      },
      sample && {
        kind: 'sample',
        id: sample.sampleId,
        label: `Échantillon · ${sample.status}`,
        assetTag: sample.assetTag,
        source: sample.source,
        at: sample.eventTime,
        readings: sample.readings,
      },
      ...evaluations.map((e) => ({
        kind: 'evaluation',
        id: e.evaluationId,
        label: `Évaluation ${e.decision} · ${e.route}`,
        assetTag: 'TRK-101',
        source: e.source,
        at: e.eventTime,
        model: e.model,
        score: e.score,
      })),
      start && {
        kind: 'production_start',
        id: start.startEventId,
        label: `production_start · ${start.status}`,
        assetTag: 'TRK-101',
        source: start.source,
        at: start.startedAt ?? start.createdAt,
        lifecycle: start,
      },
      {
        kind: 'lot',
        id: lotId,
        label: batch
          ? `${txt(batch.farm, '')} · ${txt(batch.volume, '?')} L`
          : lotId,
        assetTag: 'TK-101',
        source: 'simulation_3d',
        session: sessionId,
        at: batch ? (batch.updated_at as Date).toISOString() : null,
        pasteurization: batch?.pasteurization ?? null,
        diversions: batch?.diversions ?? null,
        stages: batch?.stages ?? null,
      },
      batch?.tank_id && {
        kind: 'tank',
        id: batch.tank_id as string,
        label:
          getAsset(batch.tank_id as string)?.name ?? (batch.tank_id as string),
        assetTag: batch.tank_id as string,
        source: 'simulation_3d',
      },
      batch && {
        kind: 'verification',
        id: `${lotId}-ST-601`,
        label: `Vérification · ${txt(batch.verification)}`,
        assetTag: 'ST-601',
        source: 'simulation_3d',
      },
      batch && {
        kind: 'release',
        id: `${lotId}-REL-701`,
        label: `Libération · ${txt(batch.release)}`,
        assetTag: 'REL-701',
        source: 'simulation_3d',
      },
    ].filter(Boolean);
    return { lotId, sessionId, nodes, manualEvents: manual, missing };
  }
}

/* ═══════════ investigation ═══════════ */

const RELATION_W: Record<Relation, number> = {
  same_asset: 1,
  upstream: 0.75,
  downstream: 0.6,
  cip_circuit: 0.55,
  control: 0.5,
  two_hops: 0.4,
  unrelated: 0,
};
const RELATION_LABEL: Record<Relation, string> = {
  same_asset: 'même équipement',
  upstream: 'équipement amont (flux produit)',
  downstream: 'équipement aval (flux produit)',
  cip_circuit: 'même circuit NEP',
  control: 'commande / enregistreur',
  two_hops: 'à deux étapes sur le flux',
  unrelated: 'sans lien',
};
const STATUS_SEVERITY: Record<string, number> = {
  invalid: 0.9,
  acquisition_error: 0.9,
  sensor_unavailable: 0.85,
  uncalibrated: 0.65,
  incomplete: 0.55,
  valid: 0.15,
};
const LEVEL_SEVERITY: Record<string, number> = {
  alarm: 1,
  warn: 0.6,
  ok: 0.1,
  info: 0.15,
};
const MANUAL_SEVERITY: Record<ManualKind, number> = {
  micro_stop: 0.75,
  product_change: 0.7,
  filter_change: 0.65,
  reel_change: 0.5,
  other: 0.45,
};

export interface Candidate {
  rank: number;
  score: number;
  at: string;
  source: Source | 'manual';
  assetTag: string;
  relation: Relation;
  kind: string;
  title: string;
  evidence: string[];
  ref: Record<string, unknown>;
}

/**
 * Investigation: given an incident (time + equipment tag), rank the events that may explain it.
 * Deterministic, explainable score (0–1):
 *   0.40 × relation   (same asset 1 · upstream .75 · downstream .6 · CIP .55 · control .5 · two hops .4)
 * + 0.35 × severity   (alarm / acquisition error / invalid … down to normal information)
 * + 0.25 × proximity  (1 at the incident time, 0 at the start of the window)
 * Only events before the incident (+5 min clock tolerance) and within the window are considered.
 */
@Injectable()
export class InvestigationService {
  constructor(private readonly store: PlatformStore) {}

  async investigate(body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const errors: string[] = [];
    if (!isAssetTag(b.assetTag))
      errors.push('assetTag : équipement absent du registre');
    const at =
      typeof b.incidentAt === 'string' ? Date.parse(b.incidentAt) : NaN;
    if (!Number.isFinite(at))
      errors.push('incidentAt : horodatage ISO-8601 attendu');
    const windowHours =
      b.windowHours === undefined ? 24 : Number(b.windowHours);
    if (!(windowHours > 0 && windowHours <= 24 * 30))
      errors.push('windowHours : entre 0 et 720');
    const sources = Array.isArray(b.sources) ? (b.sources as string[]) : null;
    if (errors.length) throw new BadRequestException(errors);
    const asset = b.assetTag as string;
    const fromMs = at - windowHours * 3600_000;
    const toMs = at + 5 * 60_000;
    const from = new Date(fromMs).toISOString();
    const to = new Date(toMs).toISOString();
    const related = ASSETS.map((a) => a.tag).filter(
      (t) => relationOf(asset, t) !== 'unrelated',
    );
    const out: Omit<Candidate, 'rank'>[] = [];

    const push = (
      c: Omit<Candidate, 'rank' | 'score' | 'relation'> & {
        severity: number;
        why: string;
      },
    ) => {
      const relation = relationOf(asset, c.assetTag);
      if (relation === 'unrelated') return;
      if (sources && !sources.includes(c.source)) return;
      const t = Date.parse(c.at);
      const proximity = Math.max(0, Math.min(1, (t - fromMs) / (at - fromMs)));
      const score =
        0.4 * RELATION_W[relation] + 0.35 * c.severity + 0.25 * proximity;
      const minutes = Math.round((at - t) / 60_000);
      out.push({
        at: c.at,
        source: c.source,
        assetTag: c.assetTag,
        relation,
        kind: c.kind,
        title: c.title,
        ref: c.ref,
        score: Math.round(score * 1000) / 1000,
        evidence: [
          `${RELATION_LABEL[relation]} (${c.assetTag}${c.assetTag !== asset ? ` → ${asset}` : ''}) : ${RELATION_W[relation].toFixed(2)} × 0,40`,
          `${c.why} : gravité ${c.severity.toFixed(2)} × 0,35`,
          `${minutes >= 0 ? `${minutes} min avant l'incident` : `${-minutes} min après (tolérance horloge)`} : proximité ${proximity.toFixed(2)} × 0,25`,
          ...c.evidence,
        ],
      });
    };

    // 1. platform event store (ESP32, simulation, DMZ)
    for (const e of await this.store.listEvents({
      assetTags: related,
      from,
      to,
      limit: 1000,
    })) {
      // contract errors (422) are data-quality issues of the sender: their asset tag is unreliable
      if (!e.assetTag || e.status === 'invalid') continue;
      const p = (e.payload ?? {}) as Record<string, unknown>;
      const isEval = e.type === 'evaluation' && e.status === 'valid';
      const unfavorable = isEval && p.decision === 'unfavorable';
      const severity = unfavorable
        ? 0.8
        : isEval
          ? 0.3
          : (STATUS_SEVERITY[e.status] ?? 0.2);
      if (severity < 0.3 && e.type !== 'simulation_status') continue; // normal readings are not candidates
      push({
        at: e.eventTime ?? e.receivedAt,
        source: e.source,
        assetTag: e.assetTag,
        kind: e.type,
        title: unfavorable
          ? `Évaluation défavorable (${String(p.sampleId)})`
          : e.type === 'tag_value'
            ? `${String(p.tag)} = ${String(p.value)} ${String(p.unit)} · ${e.status}`
            : `${e.type} · ${e.status}`,
        severity,
        why: unfavorable ? 'évaluation défavorable' : `statut ${e.status}`,
        evidence: e.reasons.slice(0, 3).map((r) => `raison enregistrée : ${r}`),
        ref: { deviceId: e.deviceId, seq: e.seq, receivedAt: e.receivedAt },
      });
    }
    // 2. manual operator events
    for (const m of await this.store.listManual({
      assetTags: related,
      from,
      to,
    })) {
      push({
        at: m.eventTime,
        source: 'manual',
        assetTag: m.assetTag,
        kind: m.kind,
        title: `${MANUAL_LABEL[m.kind]}${m.durationMin ? ` (${m.durationMin} min)` : ''}${m.note ? ` — ${m.note}` : ''}`,
        severity: MANUAL_SEVERITY[m.kind],
        why: `intervention manuelle « ${MANUAL_LABEL[m.kind]} »`,
        evidence: [
          `saisi par ${m.author} le ${m.recordedAt}`,
          ...(m.lotId ? [`lot ${m.lotId}`] : []),
        ],
        ref: { manualEventId: m.id },
      });
    }
    // 3. 3D simulation events (twin history), mapped to assets
    const db = this.store.db;
    let twinAvailable = !!db;
    if (db) {
      const { rows } = await db
        .query<{
          session_id: string;
          event_id: number;
          level: string;
          text: string;
          equipment_id: string | null;
          received_at: Date;
        }>(
          `SELECT session_id, event_id, level, text, equipment_id, received_at FROM twin.events WHERE received_at BETWEEN $1 AND $2 AND level IN ('warn','alarm') ORDER BY received_at DESC LIMIT 500`,
          [from, to],
        )
        .catch(() => {
          twinAvailable = false;
          return { rows: [] as never[] };
        });
      for (const r of rows) {
        const tag = assetOf(r.equipment_id);
        if (!tag) continue;
        push({
          at: r.received_at.toISOString(),
          source: 'simulation_3d',
          assetTag: tag,
          kind: `twin_${r.level}`,
          title: r.text,
          severity: LEVEL_SEVERITY[r.level] ?? 0.2,
          why: `événement ${r.level === 'alarm' ? "d'alarme" : "d'avertissement"} de la simulation`,
          evidence: [
            `équipement ${r.equipment_id}${r.equipment_id !== tag ? ` (rattaché à ${tag})` : ''}`,
          ],
          ref: { sessionId: r.session_id, eventId: r.event_id },
        });
      }
    }

    const ranked = out
      .sort((a, b) => b.score - a.score || b.at.localeCompare(a.at))
      .map((c, i) => ({ ...c, rank: i + 1 }));
    return {
      incident: {
        assetTag: asset,
        assetName: getAsset(asset)?.name,
        incidentAt: new Date(at).toISOString(),
        windowHours,
        description: typeof b.description === 'string' ? b.description : null,
        from,
        to,
      },
      relatedAssets: related.map((t) => ({
        tag: t,
        relation: relationOf(asset, t),
      })),
      candidates: ranked.slice(0, 30),
      timeline: [...ranked].sort((a, b) => a.at.localeCompare(b.at)),
      method:
        'score = 0,40 × relation + 0,35 × gravité + 0,25 × proximité (déterministe, sans apprentissage)',
      missing: [
        ...(twinAvailable
          ? []
          : ['historique de la simulation 3D indisponible']),
        ...(ranked.length
          ? []
          : [
              'aucun événement anormal ni intervention sur les équipements liés dans la fenêtre',
            ]),
      ],
    };
  }
}
