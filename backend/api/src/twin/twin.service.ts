import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { Subject } from 'rxjs';
import { TwinRepository, type StorageInfo } from './twin.repository';
import type {
  TwinArchiveEntry,
  TwinEvent,
  TwinHistoryPoint,
  TwinPayload,
  TwinSnapshot,
} from './twin.types';

const MAX_HISTORY = 1800; // ~30 min à 1 envoi / s (cache mémoire)
const MAX_EVENTS = 1000;
const MAX_ARCHIVE = 500; // archive en mémoire (sans PostgreSQL)
const FINISHED = 'TERMINÉ';

export type TwinMessage =
  | { type: 'snapshot'; data: TwinSnapshot }
  | { type: 'events'; data: TwinEvent[] }
  | { type: 'reset'; data: { sessionId: string } };

/**
 * Données du jumeau numérique : cache mémoire (dernier état, historique récent, événements)
 * pour la diffusion temps réel (SSE), et persistance PostgreSQL via TwinRepository.
 */
@Injectable()
export class TwinService {
  private latest: TwinSnapshot | null = null;
  private receivedAt: number | null = null;
  private history: TwinHistoryPoint[] = [];
  private events: TwinEvent[] = [];
  private lastEventId = 0;
  private archivedSessions = new Set<string>();
  private archive: TwinArchiveEntry[] = [];
  readonly stream = new Subject<TwinMessage>();

  constructor(@Optional() private readonly repo?: TwinRepository) {}

  ingest(payload: TwinPayload) {
    const s = payload?.snapshot;
    if (
      !s ||
      typeof s.sessionId !== 'string' ||
      !Array.isArray(s.sensors) ||
      !Array.isArray(s.valves)
    ) {
      throw new BadRequestException(
        'Charge utile invalide : snapshot.sessionId, sensors[] et valves[] sont requis',
      );
    }
    if (this.latest && this.latest.sessionId !== s.sessionId)
      this.resetSession(s.sessionId);
    this.latest = s;
    this.receivedAt = Date.now();
    const hw = s.sensors.find((x) => x.id === 'TT-310');
    this.history.push({
      sentAt: s.sentAt,
      simTime: s.simTime,
      state: s.production?.state,
      feedFlow: s.process?.feedFlow ?? 0,
      holdTemp: s.process?.holdTemp ?? 0,
      requiredTemp: s.process?.requiredTemp ?? 0,
      regenOut: s.process?.regenOut ?? 0,
      bufferTemp: s.process?.bufferTemp ?? 0,
      hwTemp: hw ? hw.value : null,
      cipTemp: s.cip?.temp ?? 0,
    });
    if (this.history.length > MAX_HISTORY)
      this.history.splice(0, this.history.length - MAX_HISTORY);
    const fresh = (payload.events ?? []).filter(
      (e) => typeof e?.id === 'number' && e.id > this.lastEventId,
    );
    if (fresh.length) {
      this.lastEventId = Math.max(...fresh.map((e) => e.id));
      this.events.push(...fresh);
      if (this.events.length > MAX_EVENTS)
        this.events.splice(0, this.events.length - MAX_EVENTS);
      this.stream.next({ type: 'events', data: fresh });
    }
    this.stream.next({ type: 'snapshot', data: s });
    this.repo?.record(s, fresh);
    if (
      s.production?.state === FINISHED &&
      !this.archivedSessions.has(s.sessionId)
    )
      this.archiveLots(s);
    return {
      ok: true,
      received: s.sentAt,
      newEvents: fresh.length,
      lastEventId: this.lastEventId,
      storage: this.storage().persistence,
    };
  }

  /** Scénario complet terminé : chaque lot est archivé avec les événements de la session. */
  private archiveLots(s: TwinSnapshot) {
    this.archivedSessions.add(s.sessionId);
    const archivedAt = new Date().toISOString();
    const events = [...this.events];
    for (const b of (s.batches ?? []).filter((x) => x.release !== 'À VENIR'))
      this.archive.unshift({
        sessionId: s.sessionId,
        batchId: b.id,
        archivedAt,
        scenarioId: s.scenario?.id ?? null,
        scenarioName: s.scenario?.name ?? null,
        batch: b,
        events,
      });
    this.archive.splice(MAX_ARCHIVE);
    this.repo?.archive(s);
  }

  async archived(limit = 50): Promise<TwinArchiveEntry[]> {
    const n = Math.max(1, Math.min(limit, MAX_ARCHIVE));
    if (this.repo?.isReady) return this.repo.archived(n);
    return this.archive.slice(0, n);
  }

  private resetSession(sessionId: string) {
    this.history = [];
    this.events = [];
    this.lastEventId = 0;
    this.stream.next({ type: 'reset', data: { sessionId } });
  }

  storage(): StorageInfo {
    return (
      this.repo?.info() ?? {
        persistence: 'mémoire',
        connected: false,
        url: null,
        error: 'non configuré',
      }
    );
  }

  /** Dernier état ; après un redémarrage de l'API, relu depuis PostgreSQL. */
  async getState() {
    if (!this.latest && this.repo?.isReady) {
      const last = await this.repo.latestSnapshot();
      if (last)
        return {
          source: 'simulation_3d' as const,
          connected: false,
          receivedAt: last.receivedAt,
          snapshot: last.snapshot,
          storage: this.storage(),
          fromDatabase: true,
        };
    }
    return {
      source: 'simulation_3d' as const,
      connected:
        this.receivedAt !== null && Date.now() - this.receivedAt < 5000,
      receivedAt: this.receivedAt
        ? new Date(this.receivedAt).toISOString()
        : null,
      snapshot: this.latest,
      storage: this.storage(),
      fromDatabase: false,
    };
  }

  private async currentSession(): Promise<string | null> {
    if (this.latest) return this.latest.sessionId;
    return this.repo?.isReady ? this.repo.latestSessionId() : null;
  }

  async getHistory(
    limit = 600,
    sessionId?: string,
  ): Promise<TwinHistoryPoint[]> {
    const n = Math.max(1, Math.min(limit, 20000));
    if (this.repo?.isReady && (sessionId || !this.history.length)) {
      const id = sessionId ?? (await this.currentSession());
      return id ? this.repo.history(id, n) : [];
    }
    return this.history.slice(-Math.min(n, MAX_HISTORY));
  }

  async getEvents(limit = 200, sessionId?: string): Promise<TwinEvent[]> {
    const n = Math.max(1, Math.min(limit, 5000));
    if (this.repo?.isReady && (sessionId || !this.events.length)) {
      const id = sessionId ?? (await this.currentSession());
      return id ? this.repo.events(id, n) : [];
    }
    return this.events.slice(-Math.min(n, MAX_EVENTS));
  }

  async sessions(limit = 20): Promise<unknown[]> {
    if (this.repo?.isReady) return this.repo.sessions(limit);
    return this.latest
      ? [
          {
            id: this.latest.sessionId,
            scenarioName: this.latest.scenario?.name,
            lastState: this.latest.production?.state,
            measurements: this.history.length,
          },
        ]
      : [];
  }

  async batches(limit = 100, sessionId?: string): Promise<unknown[]> {
    if (this.repo?.isReady) return this.repo.batches(limit, sessionId);
    const latest = this.latest;
    return (latest?.batches ?? [])
      .filter((b) => b.release !== 'À VENIR')
      .map((b) => ({ ...b, sessionId: latest!.sessionId }));
  }

  async sensorHistory(
    sensorId: string,
    limit = 720,
    sessionId?: string,
  ): Promise<unknown[]> {
    const id = sessionId ?? (await this.currentSession());
    if (!id || !this.repo?.isReady) return [];
    return this.repo.sensorHistory(
      id,
      sensorId,
      Math.max(1, Math.min(limit, 20000)),
    );
  }

  async storageStats() {
    return {
      ...this.storage(),
      counts: this.repo?.isReady ? await this.repo.counts() : null,
    };
  }

  getSensor(id: string) {
    return this.latest?.sensors.find((x) => x.id === id) ?? null;
  }

  async clear(database = false) {
    this.latest = null;
    this.receivedAt = null;
    this.resetSession('');
    if (database) await this.repo?.clear();
  }
}
