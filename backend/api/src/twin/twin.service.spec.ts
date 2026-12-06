import { BadRequestException } from '@nestjs/common';
import { TwinService } from './twin.service';
import type { TwinSnapshot } from './twin.types';

const snap = (sessionId: string, simTime: number): TwinSnapshot => ({
  sessionId,
  sentAt: new Date().toISOString(),
  simTime,
  clock: '06:00:00',
  scenario: { id: 1, name: 'test' },
  production: {
    state: 'EN MARCHE',
    stage: 2,
    stageName: 'Pasteurisation',
    message: '',
    progress: 0.5,
    batchId: 'LOT-001',
  },
  line: 'en production',
  cip: {
    active: false,
    phase: null,
    progress: 0,
    temp: 20,
    cond: 0.3,
    cycles: 0,
  },
  process: {
    feedFlow: 6000,
    holdTemp: 73.1,
    requiredTemp: 72,
    holdingTime: 15.6,
    requiredHold: 15,
    compliant: true,
    fdv: 'AVANT',
    regenOut: 62.9,
    bufferTemp: 6.5,
  },
  sensors: [
    {
      id: 'TT-303',
      label: 'Sortie chambreur',
      zone: 'Pasteurisation',
      value: 73.1,
      unit: '°C',
      alarmLow: 72,
      alarmHigh: null,
      inAlarm: false,
    },
  ],
  valves: [
    {
      id: 'FDV-301',
      name: 'Dérivation',
      kind: 'diversion',
      state: 'AVANT',
      open: true,
      opening: 100,
      mode: 'auto',
    },
  ],
  pumps: [],
  tanks: [],
  batches: [],
});

describe('TwinService (sans base de données)', () => {
  let svc: TwinService;
  beforeEach(() => (svc = new TwinService()));

  it('stocke le dernier état, l’historique et les nouveaux événements', async () => {
    svc.ingest({
      snapshot: snap('A', 1),
      events: [
        { id: 1, t: 1, clock: '', level: 'ok', text: 'Production lancée' },
      ],
    });
    svc.ingest({
      snapshot: snap('A', 2),
      events: [
        { id: 1, t: 1, clock: '', level: 'ok', text: 'doublon' },
        { id: 2, t: 2, clock: '', level: 'info', text: 'suite' },
      ],
    });
    const st = await svc.getState();
    expect(st.snapshot?.simTime).toBe(2);
    expect(st.connected).toBe(true);
    expect(st.storage.persistence).toBe('mémoire');
    expect((await svc.getHistory()).length).toBe(2);
    const events = await svc.getEvents();
    expect(events.map((e) => e.text)).toEqual(['Production lancée', 'suite']);
    expect(svc.getSensor('TT-303')?.value).toBe(73.1);
  });

  it('réinitialise l’historique quand la session du jumeau change', async () => {
    svc.ingest({
      snapshot: snap('A', 1),
      events: [{ id: 5, t: 1, clock: '', level: 'info', text: 'x' }],
    });
    svc.ingest({
      snapshot: snap('B', 0),
      events: [
        { id: 1, t: 0, clock: '', level: 'info', text: 'nouvelle session' },
      ],
    });
    expect((await svc.getHistory()).length).toBe(1);
    const events = await svc.getEvents();
    expect(events.map((e) => e.text)).toEqual(['nouvelle session']);
  });

  it('archive les lots une seule fois quand le scénario est terminé', async () => {
    const lot = {
      id: 'LOT-001',
      farm: 'Ferme test',
      volume: 3000,
      milkscan: 'ACCEPTÉ',
      pasteurization: 'conforme',
      diversions: 0,
      tankId: 'T-501',
      verification: 'CONFORME',
      release: 'LIBÉRÉ',
      stages: [],
    };
    const upcoming = { ...lot, id: 'LOT-002', release: 'À VENIR' };
    const running = { ...snap('A', 1), batches: [lot, upcoming] };
    svc.ingest({
      snapshot: running,
      events: [
        { id: 1, t: 1, clock: '', level: 'ok', text: 'Production lancée' },
      ],
    });
    expect(await svc.archived()).toEqual([]);
    const done = {
      ...running,
      simTime: 2,
      production: { ...running.production, state: 'TERMINÉ' },
    };
    svc.ingest({
      snapshot: done,
      events: [{ id: 2, t: 2, clock: '', level: 'ok', text: 'Fin' }],
    });
    svc.ingest({ snapshot: { ...done, simTime: 3 } });
    const archive = await svc.archived();
    expect(archive.map((a) => a.batchId)).toEqual(['LOT-001']);
    expect(archive[0].batch.release).toBe('LIBÉRÉ');
    expect(archive[0].events.map((e) => e.text)).toEqual([
      'Production lancée',
      'Fin',
    ]);
  });

  it('rejette une charge utile invalide', () => {
    expect(() => svc.ingest({} as never)).toThrow(BadRequestException);
  });
});
