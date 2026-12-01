// Simulated sources for the platform ingestion API (POST /api/v1/ingest, contract v2).
//
//   node scripts/iot-device-sim.mjs [scenario] [sampleId]
//
// physical_iot (ESP32 at TRK-101):
//   favorable     measurement + favorable evaluation (route accept_to_reception) → one production_start (default)
//   unfavorable   measurement + unfavorable evaluation (route reject_tanker)    → no production_start
//   retry         same records sent again (same seq) → 409, still one start; a second favorable evaluation → no second start
//   incomplete    measurement without temperature → "incomplete", favorable evaluation does not start production
//   sensor        pH probe reports sensor_unavailable (value null) → no production_start
//   invalid       wrong unit / range / source / asset / future time, wrong key → 422 kept and flagged, 401
// dmz_tag (plant DMZ gateway):
//   dmz           a few industrial tags (TT-303, FT-301, FDV-301, TT-401), one with bad quality
//   all           everything above
//
// env: API_URL (http://localhost:3001) · ESP_ID/ESP_KEY (esp32-recv-01/dev-esp32-key) · DMZ_ID/DMZ_KEY (dmz-gw-01/dev-dmz-key)
import { randomUUID } from 'node:crypto';

const API = (process.env.API_URL || 'http://localhost:3001').replace(/\/$/, '');
const ESP = { id: process.env.ESP_ID || 'esp32-recv-01', key: process.env.ESP_KEY || 'dev-esp32-key', source: 'physical_iot' };
const DMZ = { id: process.env.DMZ_ID || 'dmz-gw-01', key: process.env.DMZ_KEY || 'dev-dmz-key', source: 'dmz_tag' };
const [scenario = 'favorable', sampleArg] = process.argv.slice(2);

// Per-device counter: time based so it keeps increasing across runs of this script.
let counter = Date.now() * 10;
const nextSeq = () => ++counter;
const now = () => new Date().toISOString();
const sid = (tag) => sampleArg || `SMP-${now().slice(0, 10).replace(/-/g, '')}-${tag}-${randomUUID().slice(0, 6)}`;

async function send(dev, label, body, headers = {}) {
  const res = await fetch(`${API}/api/v1/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': dev.id, 'X-Device-Key': dev.key, ...headers },
    body: JSON.stringify(body),
  }).catch((e) => {
    console.error(`API injoignable (${API}) : ${e.message}`);
    process.exit(1);
  });
  const a = await res.json().catch(() => ({}));
  const extra = a.production ? ` → ${a.production.startEventId} [${a.production.status}${a.production.created ? ', créé' : ''}]` : '';
  console.log(`${String(res.status).padEnd(4)} ${label.padEnd(36)} ${a.outcome ?? a.message ?? ''}${a.status ? ` · ${a.status}` : ''}${extra}`);
  for (const r of a.reasons ?? []) console.log(`       · ${r}`);
  if (a.noStart) console.log(`       · ${a.noStart}`);
  return a;
}

const record = (dev, type, assetTag, payload, o = {}) => ({ schemaVersion: 2, source: dev.source, deviceId: dev.id, seq: nextSeq(), type, assetTag, eventTime: now(), payload, ...o });
const R = (ph = 6.68, ec = 4.9, t = 4.3) => [
  { quantity: 'ph', value: ph, unit: 'pH', status: 'valid' },
  { quantity: 'conductivity', value: ec, unit: 'mS/cm', status: 'valid' },
  { quantity: 'temperature', value: t, unit: '°C', status: 'valid' },
];
const measurement = (sampleId, readings = R()) => record(ESP, 'measurement', 'TRK-101', { sampleId, tankerId: 'CIT-12', status: 'valid', readings });
const evaluation = (sampleId, decision, basedOnSeq, evaluationId = `EV-${sampleId}`) =>
  record(ESP, 'evaluation', 'TRK-101', { evaluationId, sampleId, decision, route: decision === 'favorable' ? 'accept_to_reception' : 'reject_tanker', model: 'regle-demo-v1', score: decision === 'favorable' ? 0.93 : 0.21, basedOnSeq });

async function favorable(tag = 'OK') {
  const s = sid(tag);
  console.log(`\n— ${s} : favorable`);
  const m = measurement(s);
  await send(ESP, 'mesure', m);
  const e = evaluation(s, 'favorable', [m.seq]);
  await send(ESP, 'évaluation favorable', e);
  return { s, m, e };
}

const scenarios = {
  favorable,
  async unfavorable() {
    const s = sid('KO');
    console.log(`\n— ${s} : défavorable (pH acide), camion refusé localement`);
    const m = measurement(s, R(6.31, 6.9));
    await send(ESP, 'mesure', m);
    await send(ESP, 'évaluation défavorable', evaluation(s, 'unfavorable', [m.seq]));
  },
  async retry() {
    const { s, m, e } = await favorable('RETRY');
    console.log('  … renvoi des mêmes enregistrements (même seq) :');
    await send(ESP, 'mesure (renvoi)', m);
    await send(ESP, 'évaluation (renvoi)', e);
    await send(ESP, 'même seq, contenu modifié', { ...m, payload: { ...m.payload, tankerId: 'CIT-99' } });
    console.log('  … seconde évaluation favorable du même échantillon :');
    await send(ESP, 'autre évaluation favorable', evaluation(s, 'favorable', [m.seq], `EV-${s}-bis`));
  },
  async incomplete() {
    const s = sid('INC');
    console.log(`\n— ${s} : mesure incomplète (sans température)`);
    const m = measurement(s, R().slice(0, 2));
    await send(ESP, 'mesure incomplète', m);
    await send(ESP, 'évaluation favorable', evaluation(s, 'favorable', [m.seq]));
  },
  async sensor() {
    const s = sid('SENS');
    console.log(`\n— ${s} : sonde pH indisponible`);
    const m = measurement(s, [{ quantity: 'ph', value: null, unit: 'pH', status: 'sensor_unavailable' }, ...R().slice(1)]);
    await send(ESP, 'mesure (pH sensor_unavailable)', m);
    await send(ESP, 'évaluation favorable', evaluation(s, 'favorable', [m.seq]));
  },
  async invalid() {
    const s = sid('BAD');
    console.log('\n— enregistrements invalides (conservés et signalés)');
    await send(ESP, 'unité et plage fausses', measurement(s, [{ quantity: 'ph', value: 19, unit: 'mS/cm' }]));
    await send(ESP, 'source simulée annoncée', { ...measurement(s), source: 'simulation_3d' });
    await send(ESP, 'équipement inconnu', { ...measurement(s), assetTag: 'XX-999' });
    await send(ESP, 'sous-équipement au lieu de l’actif', { ...measurement(s), assetTag: 'TT-101' });
    await send(ESP, 'eventTime dans le futur', { ...measurement(s), eventTime: '2099-01-01T00:00:00Z' });
    await send(ESP, 'route incohérente', { ...evaluation(s, 'favorable'), payload: { ...evaluation(s, 'favorable').payload, route: 'reject_tanker' } });
    await send(ESP, 'mauvaise clé', measurement(s), { 'X-Device-Key': 'mauvaise-cle' });
  },
  async dmz() {
    console.log('\n— tags industriels de la DMZ');
    await send(DMZ, 'TT-303 sortie chambreur', record(DMZ, 'tag_value', 'HT-301', { tag: 'TT-303', value: 72.4, unit: '°C', quality: 'good' }));
    await send(DMZ, 'FT-301 débit', record(DMZ, 'tag_value', 'E-301', { tag: 'FT-301', value: 6000, unit: 'L/h', quality: 'good' }));
    await send(DMZ, 'FDV-301 position', record(DMZ, 'tag_value', 'FDV-301', { tag: 'FDV-301', value: 'FORWARD', unit: 'state', quality: 'good' }));
    await send(DMZ, 'TT-401 qualité bad', record(DMZ, 'tag_value', 'TK-401', { tag: 'TT-401', value: 0, unit: '°C', quality: 'bad' }));
    await send(DMZ, 'TT-303 sur le mauvais actif', record(DMZ, 'tag_value', 'E-301', { tag: 'TT-303', value: 72, unit: '°C', quality: 'good' }));
  },
};

if (scenario === 'all') for (const k of ['favorable', 'unfavorable', 'retry', 'incomplete', 'sensor', 'invalid', 'dmz']) await scenarios[k]();
else if (scenarios[scenario]) await scenarios[scenario]();
else {
  console.error(`scénario inconnu « ${scenario} » (${Object.keys(scenarios).join(', ')}, all)`);
  process.exit(1);
}
