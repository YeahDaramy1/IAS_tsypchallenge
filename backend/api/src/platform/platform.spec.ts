import { createServer } from 'node:http';
import { Esp32HttpWatcher, hasPowerOn } from './esp32-http.watcher';
import { relationOf, assetOf } from './assets';
import { DeviceRegistry } from './devices';
import { IngestService, startEventIdFor } from './ingest.service';
import {
  GenealogyService,
  InvestigationService,
  ManualEventsService,
} from './operations.service';
import { PlatformStore } from './platform.store';
import type { StartCommand } from './platform.types';

describe('Platform ingestion and services (stockage mémoire)', () => {
  let svc: IngestService;
  let store: PlatformStore;
  let reg: DeviceRegistry;
  let commands: StartCommand[];
  const dev = (id: string, key: string) => reg.authenticate(id, key)!;

  beforeEach(() => {
    process.env.PLATFORM_DEVICES =
      'esp-a:physical_iot:key-esp-a,esp-b:physical_iot:key-esp-b,sim-3d:simulation_3d:key-sim-3d,dmz-1:dmz_tag:key-dmz-1';
    reg = new DeviceRegistry();
    store = new PlatformStore();
    svc = new IngestService(store, reg);
    commands = [];
    svc.commands$.subscribe((c) => commands.push(c));
    svc.simConnected();
  });

  const now = () => new Date().toISOString();
  const rec = <P extends object>(
    deviceId: string,
    source: string,
    seq: number,
    type: string,
    assetTag: string,
    payload: P,
  ) => ({
    schemaVersion: 2,
    source,
    deviceId,
    seq,
    type,
    assetTag,
    eventTime: now(),
    payload,
  });
  const readings = (o: Record<string, unknown> = {}) => [
    { quantity: 'ph', value: 6.7, unit: 'pH' },
    { quantity: 'conductivity', value: 4.8, unit: 'mS/cm' },
    { quantity: 'temperature', value: 4.2, unit: '°C' },
    ...((o.extra as unknown[]) ?? []),
  ];
  const measure = (seq: number, sampleId = 'S-1', rs: unknown[] = readings()) =>
    rec('esp-a', 'physical_iot', seq, 'measurement', 'TRK-101', {
      sampleId,
      tankerId: 'CIT-12',
      readings: rs,
    });
  const evaluate = (seq: number, o: Record<string, unknown> = {}) =>
    rec('esp-a', 'physical_iot', seq, 'evaluation', 'TRK-101', {
      evaluationId: `E-${seq}`,
      sampleId: 'S-1',
      decision: 'favorable',
      route: 'accept_to_reception',
      model: 'regle-demo-v1',
      ...o,
    });
  const ack = (
    seq: number,
    status: string,
    extra: Record<string, unknown> = {},
  ) =>
    rec('sim-3d', 'simulation_3d', seq, 'simulation_status', 'TRK-101', {
      startEventId: startEventIdFor('S-1'),
      status,
      ...extra,
    });

  it('authentication is mandatory: unknown device or wrong key is refused', () => {
    expect(reg.authenticate('esp-a', 'wrong-key')).toBeNull();
    expect(reg.authenticate('ghost', 'key-esp-a')).toBeNull();
    expect(reg.authenticate(undefined, undefined)).toBeNull();
  });

  it('validates schema, units, source, asset and timestamps — invalid records are kept and flagged', async () => {
    const r = await svc.ingest(
      {
        ...measure(1, 'S-x', [{ quantity: 'ph', value: 19, unit: 'mS/cm' }]),
        source: 'simulation_3d',
        assetTag: 'XX-999',
        eventTime: '2099-01-01T00:00:00Z',
      },
      dev('esp-a', 'key-esp-a'),
    );
    expect(r.outcome).toBe('invalid');
    const text = r.reasons.join(' | ');
    for (const k of ['source', 'assetTag', 'eventTime', '.unit', 'hors plage'])
      expect(text).toContain(k);
    const kept = await store.getEvent('esp-a', 1);
    expect(kept?.status).toBe('invalid');
  });

  it('stores event time and arrival time, and is idempotent on (device_id, seq) — 409 treated as delivered', async () => {
    const m = measure(1);
    expect((await svc.ingest(m, dev('esp-a', 'key-esp-a'))).outcome).toBe(
      'delivered',
    );
    const e = await store.getEvent('esp-a', 1);
    expect(e?.eventTime).toBe(m.eventTime);
    expect(e?.receivedAt).toBeTruthy();
    const again = await svc.ingest(m, dev('esp-a', 'key-esp-a'));
    expect(again.outcome).toBe('duplicate');
    expect(again.samePayload).toBe(true);
    const changed = await svc.ingest(
      { ...m, payload: { ...m.payload, tankerId: 'CIT-99' } },
      dev('esp-a', 'key-esp-a'),
    );
    expect(changed.outcome).toBe('duplicate');
    expect(changed.samePayload).toBe(false);
    expect(await store.listSeries({ assetTag: 'TRK-101' })).toHaveLength(3); // not stored twice
  });

  it('uses the IoT status vocabulary: incomplete and sensor_unavailable never start production', async () => {
    const incomplete = await svc.ingest(
      measure(1, 'S-1', readings().slice(0, 2)),
      dev('esp-a', 'key-esp-a'),
    );
    expect(incomplete.status).toBe('incomplete');
    const ev = await svc.ingest(evaluate(2), dev('esp-a', 'key-esp-a'));
    expect(ev.outcome).toBe('delivered');
    expect(ev.production).toBeUndefined();
    expect(ev.noStart).toContain('incomplete');

    const broken = [
      { quantity: 'ph', value: null, unit: 'pH', status: 'sensor_unavailable' },
      ...readings().slice(1),
    ];
    const s2 = await svc.ingest(
      measure(3, 'S-2', broken),
      dev('esp-a', 'key-esp-a'),
    );
    expect(s2.status).toBe('sensor_unavailable');
    expect(commands).toHaveLength(0);
  });

  it('records the ESP32 evaluation and sends production_start once, only after a valid non-duplicate favorable event', async () => {
    await svc.ingest(measure(1), dev('esp-a', 'key-esp-a'));
    const incoherent = await svc.ingest(
      evaluate(2, { route: 'reject_tanker' }),
      dev('esp-a', 'key-esp-a'),
    );
    expect(incoherent.outcome).toBe('invalid');
    const first = await svc.ingest(
      evaluate(3, { basedOnSeq: [1] }),
      dev('esp-a', 'key-esp-a'),
    );
    expect(first.production).toMatchObject({
      startEventId: 'ps-S-1',
      created: true,
    });
    const retried = await svc.ingest(
      evaluate(3, { basedOnSeq: [1] }),
      dev('esp-a', 'key-esp-a'),
    );
    expect(retried.outcome).toBe('duplicate');
    const other = await svc.ingest(evaluate(4), dev('esp-a', 'key-esp-a'));
    expect(other.production).toMatchObject({ created: false });
    expect(commands.map((c) => c.startEventId)).toEqual(['ps-S-1']);
    const unfav = await svc.ingest(
      rec('esp-a', 'physical_iot', 5, 'measurement', 'TRK-101', {
        sampleId: 'S-3',
        readings: readings(),
      }),
      dev('esp-a', 'key-esp-a'),
    );
    expect(unfav.outcome).toBe('delivered');
    const refused = await svc.ingest(
      evaluate(6, {
        sampleId: 'S-3',
        evaluationId: 'E-x',
        decision: 'unfavorable',
        route: 'reject_tanker',
      }),
      dev('esp-a', 'key-esp-a'),
    );
    expect(refused.noStart).toContain('unfavorable');
  });

  it('keeps physical and simulated data apart: a simulated source cannot evaluate a physical sample', async () => {
    await svc.ingest(measure(1), dev('esp-a', 'key-esp-a'));
    const sim = await svc.ingest(
      rec('sim-3d', 'simulation_3d', 1, 'evaluation', 'TRK-101', {
        evaluationId: 'E-sim',
        sampleId: 'S-1',
        decision: 'favorable',
        route: 'accept_to_reception',
        model: 'm',
      }),
      dev('sim-3d', 'key-sim-3d'),
    );
    expect(sim.outcome).toBe('invalid');
    expect(sim.reasons.join()).toContain('physical_iot');
    expect(
      (
        await store.listSeries({
          assetTag: 'TRK-101',
          sources: ['simulation_3d'],
        })
      ).length,
    ).toBe(0);
  });

  it('accepts DMZ tags only for their own asset and unit, mapping OPC UA quality', async () => {
    const dmz = dev('dmz-1', 'key-dmz-1');
    const ok = await svc.ingest(
      rec('dmz-1', 'dmz_tag', 1, 'tag_value', 'HT-301', {
        tag: 'TT-303',
        value: 72.4,
        unit: '°C',
        quality: 'good',
      }),
      dmz,
    );
    expect(ok).toMatchObject({ outcome: 'delivered', status: 'valid' });
    const bad = await svc.ingest(
      rec('dmz-1', 'dmz_tag', 2, 'tag_value', 'HT-301', {
        tag: 'TT-303',
        value: 0,
        unit: '°C',
        quality: 'bad',
      }),
      dmz,
    );
    expect(bad.status).toBe('acquisition_error');
    const wrong = await svc.ingest(
      rec('dmz-1', 'dmz_tag', 3, 'tag_value', 'E-301', {
        tag: 'TT-303',
        value: 72,
        unit: '°C',
        quality: 'good',
      }),
      dmz,
    );
    expect(wrong.outcome).toBe('invalid');
  });

  it('acknowledgements: received ≠ started, statuses never go back, lot linked for genealogy', async () => {
    await svc.ingest(measure(1), dev('esp-a', 'key-esp-a'));
    await svc.ingest(evaluate(2), dev('esp-a', 'key-esp-a'));
    const sim = dev('sim-3d', 'key-sim-3d');
    expect((await svc.ingest(ack(1, 'received'), sim)).production?.status).toBe(
      'received',
    );
    expect(
      (
        await svc.ingest(
          ack(2, 'started', { lotId: 'LOT-001', simSessionId: 'sess-1' }),
          sim,
        )
      ).production?.status,
    ).toBe('started');
    expect((await svc.ingest(ack(3, 'received'), sim)).outcome).toBe('invalid');
    const g = await new GenealogyService(store).genealogy('LOT-001');
    expect(g.nodes.map((n) => (n as { kind: string }).kind)).toEqual([
      'tanker',
      'sample',
      'evaluation',
      'production_start',
      'lot',
    ]);
    expect(g.missing.join()).toContain('historique du jumeau');
  });

  it('manual events need valid input and produce reminders (overdue / due soon)', async () => {
    const manual = new ManualEventsService(store);
    await expect(
      manual.create(
        { kind: 'micro_stop', assetTag: 'E-301', eventTime: now() },
        'Op',
      ),
    ).rejects.toThrow();
    const old = new Date(Date.now() - 200 * 3600_000).toISOString(); // older than 7 days: allowed for operators
    await manual.create(
      {
        kind: 'filter_change',
        assetTag: 'E-301',
        eventTime: old,
        reminderHours: 48,
      },
      'Op',
    );
    await manual.create(
      {
        kind: 'reel_change',
        assetTag: 'T-501',
        eventTime: now(),
        reminderHours: 100,
      },
      'Op',
    );
    await expect(
      manual.create(
        {
          kind: 'filter_change',
          assetTag: 'E-301',
          eventTime: new Date(Date.now() - 200 * 86_400_000).toISOString(),
        },
        'Op',
      ),
    ).rejects.toThrow(); // > 90 days
    const r = await manual.reminders();
    expect(r.find((x) => x.kind === 'filter_change')?.state).toBe('overdue');
    expect(r.find((x) => x.kind === 'reel_change')?.state).toBe('ok');
  });

  it('ESP32 power on: only the very first one starts scenario 6 (heat-exchanger anomaly) in the twin', async () => {
    const sent: { scenarioId: number }[] = [];
    svc.scenarios$.subscribe((c) => sent.push(c));
    const first = await svc.powerOn(dev('esp-a', 'key-esp-a'));
    expect(first.triggered).toBe(true);
    expect(first.command?.scenarioId).toBe(6);
    // a twin is connected (simConnected in beforeEach): sent at once, nothing left waiting
    expect(svc.takePendingScenario()).toBeNull();
    const again = await svc.powerOn(dev('esp-a', 'key-esp-a'));
    const other = await svc.powerOn(dev('esp-b', 'key-esp-b'));
    expect(again.triggered).toBe(false);
    expect(other.triggered).toBe(false);
    expect(again.firedAt).toBe(first.firedAt);
    expect(sent).toHaveLength(1);
  });

  it('ESP32 power on with no 3D twin open: the command waits and goes to the first page that connects', async () => {
    svc.simDisconnected();
    const sent: unknown[] = [];
    svc.scenarios$.subscribe((c) => sent.push(c));
    const first = await svc.powerOn(dev('esp-a', 'key-esp-a'));
    expect(first.triggered).toBe(true);
    expect(sent).toHaveLength(0);
    expect(svc.takePendingScenario()?.scenarioId).toBe(6);
    expect(svc.takePendingScenario()).toBeNull(); // handed over once only
  });

  it('ESP32 over HTTP: {"msg":"power on"} in the board JSON starts scenario 6 once', async () => {
    const board = {
      ph: 5.86,
      temp: 17.69,
      con: 4.51,
      liq: 'Lait normal',
      milk: true,
      why: 'pH5.86 4.51mS',
      phok: true,
      tok: true,
      ecok: true,
      n: 22,
      age: 592,
      msg: 'power on',
    };
    expect(hasPowerOn(board)).toBe(true);
    expect(hasPowerOn({ ...board, msg: '' })).toBe(false);
    const server = createServer((_, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(board));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const { port } = server.address() as { port: number };
    process.env.ESP32_DATA_URL = `http://127.0.0.1:${port}/data`;
    process.env.ESP32_HTTP_DEVICE = 'esp-a';
    process.env.ESP32_POLL_MS = '50';
    const sent: { scenarioId: number }[] = [];
    svc.scenarios$.subscribe((c) => sent.push(c));
    const watcher = new Esp32HttpWatcher(svc, reg);
    watcher.onModuleInit();
    await new Promise((r) => setTimeout(r, 400)); // several polls, still one start
    watcher.onModuleDestroy();
    server.close();
    delete process.env.ESP32_DATA_URL;
    delete process.env.ESP32_HTTP_DEVICE;
    delete process.env.ESP32_POLL_MS;
    expect(sent).toHaveLength(1);
    expect(sent[0].scenarioId).toBe(6);
  });

  it('asset registry maps sub-equipment and topology', () => {
    expect(assetOf('TT-303')).toBe('HT-301');
    expect(assetOf('V-512')).toBe('T-501');
    expect(relationOf('HT-301', 'E-301')).toBe('upstream');
    expect(relationOf('HT-301', 'FDV-301')).toBe('downstream');
    expect(relationOf('E-301', 'CIP-901')).toBe('cip_circuit');
    expect(relationOf('TRK-101', 'REL-701')).toBe('unrelated');
  });

  it('investigation ranks related, severe, recent events first and explains every score', async () => {
    const dmz = dev('dmz-1', 'key-dmz-1');
    const t = Date.now();
    const at = (min: number) => new Date(t - min * 60_000).toISOString();
    await svc.ingest(
      {
        ...rec('dmz-1', 'dmz_tag', 1, 'tag_value', 'HT-301', {
          tag: 'TT-303',
          value: 0,
          unit: '°C',
          quality: 'bad',
        }),
        eventTime: at(10),
      },
      dmz,
    );
    await svc.ingest(
      {
        ...rec('dmz-1', 'dmz_tag', 2, 'tag_value', 'T-501', {
          tag: 'LT-501',
          value: 0,
          unit: '%',
          quality: 'bad',
        }),
        eventTime: at(5),
      },
      dmz,
    );
    await new ManualEventsService(store).create(
      { kind: 'product_change', assetTag: 'E-301', eventTime: at(600) },
      'Op',
    );
    const res = await new InvestigationService(store).investigate({
      assetTag: 'HT-301',
      incidentAt: new Date(t).toISOString(),
      windowHours: 24,
    });
    expect(res.candidates[0]).toMatchObject({
      assetTag: 'HT-301',
      relation: 'same_asset',
      rank: 1,
    });
    expect(res.candidates.some((c) => c.assetTag === 'T-501')).toBe(false); // unrelated asset excluded
    expect(res.candidates.find((c) => c.source === 'manual')?.relation).toBe(
      'upstream',
    );
    expect(res.candidates[0].evidence.length).toBeGreaterThanOrEqual(3);
    // a contract-invalid record (wrong asset for TT-303) is never a candidate
    await svc.ingest(
      {
        ...rec('dmz-1', 'dmz_tag', 9, 'tag_value', 'E-301', {
          tag: 'TT-303',
          value: 72,
          unit: '°C',
          quality: 'good',
        }),
        eventTime: at(1),
      },
      dmz,
    );
    const again = await new InvestigationService(store).investigate({
      assetTag: 'HT-301',
      incidentAt: new Date(t).toISOString(),
      windowHours: 24,
    });
    expect(again.candidates.some((c) => c.title.includes('invalid'))).toBe(
      false,
    );
  });
});
