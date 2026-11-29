import { BadRequestException, Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';
import type {
  TwinEvent,
  TwinHistoryPoint,
  TwinPayload,
  TwinSnapshot,
} from './twin.types';

const MAX_HISTORY = 1800; // ~30 min à 1 envoi / s
const MAX_EVENTS = 1000;

export type TwinMessage =
  | { type: 'snapshot'; data: TwinSnapshot }
  | { type: 'events'; data: TwinEvent[] }
  | { type: 'reset'; data: { sessionId: string } };

/**
 * Stockage en mémoire des données du jumeau numérique (dernier état, historique, événements)
 * et diffusion temps réel aux tableaux de bord abonnés (SSE).
 */
@Injectable()
export class TwinService {
  private latest: TwinSnapshot | null = null;
  private receivedAt: number | null = null;
  private history: TwinHistoryPoint[] = [];
  private events: TwinEvent[] = [];
  private lastEventId = 0;
  readonly stream = new Subject<TwinMessage>();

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
    return {
      ok: true,
      received: s.sentAt,
      newEvents: fresh.length,
      lastEventId: this.lastEventId,
    };
  }

  private resetSession(sessionId: string) {
    this.history = [];
    this.events = [];
    this.lastEventId = 0;
    this.stream.next({ type: 'reset', data: { sessionId } });
  }

  getState() {
    return {
      connected:
        this.receivedAt !== null && Date.now() - this.receivedAt < 5000,
      receivedAt: this.receivedAt
        ? new Date(this.receivedAt).toISOString()
        : null,
      snapshot: this.latest,
    };
  }

  getHistory(limit = 600) {
    return this.history.slice(-Math.max(1, Math.min(limit, MAX_HISTORY)));
  }

  getEvents(limit = 200) {
    return this.events.slice(-Math.max(1, Math.min(limit, MAX_EVENTS)));
  }

  getSensor(id: string) {
    return this.latest?.sensors.find((x) => x.id === id) ?? null;
  }

  clear() {
    this.latest = null;
    this.receivedAt = null;
    this.resetSession('');
  }
}
