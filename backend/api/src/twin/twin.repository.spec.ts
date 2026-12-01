import { TwinRepository } from './twin.repository';
import type { TwinSnapshot } from './twin.types';

// Test d'intégration : exécuté uniquement si TWIN_TEST_DATABASE_URL pointe vers une base PostgreSQL jetable.
const url = process.env.TWIN_TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

const snap = (sessionId: string, simTime: number): TwinSnapshot => ({
  sessionId,
  sentAt: new Date().toISOString(),
  simTime,
  clock: '06:00:00',
  scenario: { id: 1, name: 'test' },
  production: {
    state: 'EN MARCHE',
    stage: 3,
    stageName: 'Pasteurisation',
    message: '',
    progress: 0.5,
    batchId: 'LOT-T',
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
    holdTemp: 73,
    requiredTemp: 72,
    holdingTime: 15.6,
    requiredHold: 15,
    compliant: true,
    fdv: 'AVANT',
    regenOut: 63,
    bufferTemp: 5,
  },
  sensors: [
    {
      id: 'TT-303',
      label: 'Sortie chambreur',
      zone: 'Pasteurisation',
      value: 73 + simTime,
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
      mode: 'AUTO',
    },
  ],
  pumps: [],
  tanks: [],
  batches: [
    {
      id: 'LOT-T',
      farm: 'Ferme test',
      volume: 1000,
      milkscan: 'ACCEPTÉ',
      pasteurization: 'en cours',
      diversions: 0,
      tankId: null,
      verification: null,
      release: 'EN_ATTENTE',
      stages: [],
    },
  ],
});

d('TwinRepository (PostgreSQL)', () => {
  let repo: TwinRepository;
  const session = `test-${Date.now()}`;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    repo = new TwinRepository();
    await repo.onModuleInit();
  });
  afterAll(() => repo.onModuleDestroy());

  it('crée le schéma, enregistre et relit mesures, événements, lots et historique capteur', async () => {
    expect(repo.isReady).toBe(true);
    repo.record(snap(session, 1), [
      {
        id: 1,
        t: 1,
        clock: '06:00:01',
        level: 'ok',
        text: 'Production lancée',
      },
    ]);
    repo.record(snap(session, 2), [
      { id: 1, t: 1, clock: '06:00:01', level: 'ok', text: 'doublon ignoré' },
    ]);
    await repo.flush();
    expect((await repo.history(session)).map((h) => h.simTime)).toEqual([1, 2]);
    expect((await repo.events(session)).map((e) => e.text)).toEqual([
      'Production lancée',
    ]);
    expect(await repo.latestSessionId()).toBe(session);
    const batches = (await repo.batches(10, session)) as {
      id: string;
      milkscan: string;
    }[];
    expect(batches[0]).toMatchObject({ id: 'LOT-T', milkscan: 'ACCEPTÉ' });
    const tt = await repo.sensorHistory(session, 'TT-303');
    expect(tt[0].value).toBe(74);
  });
});
