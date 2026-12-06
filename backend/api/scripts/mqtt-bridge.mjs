// MQTT → platform bridge for the liquid-analyser ESP32 (sketch esp32_smart_classifier: pH + EC + DS18B20 + LCD).
//
// The ESP32 publishes a JSON reading every 5 s on an MQTT broker over TLS (Mosquitto, port 8883):
//   lab/liquid01/data    {"ph":6.62,"temperature_c":4.31,"conductivity_mS_cm":4.812,"ph_ok":true,"temp_ok":true,
//                         "ec_ok":true,"liquid":"Milk","confidence":87}   (ec_ok / liquid / confidence: iot/esp32-liquid-analyzer)
//   lab/liquid01/status  "online" | "offline" (retained, Last Will)
//   "power on" on any of these topics — the ESP32 sends {"message":"power on"} on lab/liquid01/data (plain text, or
//   any JSON field equal to "power on", also works; readings in the same JSON are still forwarded): forwarded to
//   POST /api/v1/iot/power-on. The platform keeps the first one only, which starts the heat-exchanger anomaly
//   scenario (6) in the 3D twin.
// This bridge subscribes to the broker and forwards each reading to POST /api/v1/ingest as a contract-v2
// `measurement` (source physical_iot). It never sends an `evaluation`, so it can never start production:
// the ESP32's on-board classifier recognises a liquid (water, milk, vinegar…), it is not an acceptance decision.
//
//   npm run iot:mqtt-bridge           forward readings to the platform
//   npm run iot:mqtt-check            connect to the broker, print the first reading, exit (no API needed)
//
// Broker (same values as the sketch and the Mosquitto guide):
//   MQTT_URL            mqtts://192.168.1.50:8883
//   MQTT_USER / MQTT_PASS
//   MQTT_CA             path to the broker's ca.crt (or server.crt when the broker uses one self-signed certificate)
//   MQTT_SKIP_HOSTNAME  1 = check the certificate against MQTT_CA but not the host name (= mosquitto_sub --insecure).
//                       Needed when the certificate's CN is not the broker's address (e.g. CN=mosquitto, IP URL).
//   MQTT_INSECURE       1 = no certificate check at all (encrypted, unauthenticated broker). Avoid outside a lab.
//   MQTT_TOPIC          lab/liquid01      (subscribes to <topic>/#: readings on /data, "online"/"offline" on /status)
// Platform:
//   API_URL             http://localhost:3001
//   ESP_ID / ESP_KEY    esp32-recv-01 / dev-esp32-key (a physical_iot device declared in PLATFORM_DEVICES)
//   ASSET_TAG           TRK-101           TANKER_ID  CIT-12
//   SAMPLE_PREFIX       SMP-<yyyymmdd>-LIQ01
//   MIN_INTERVAL_S      5                 forward at most one reading per interval (0 = every reading)
import { readFileSync } from 'node:fs';
import mqtt from 'mqtt';

const env = process.env;
const API = (env.API_URL || 'http://localhost:3001').replace(/\/$/, '');
const DEVICE = { id: env.ESP_ID || 'esp32-recv-01', key: env.ESP_KEY || 'dev-esp32-key' };
const ASSET = env.ASSET_TAG || 'TRK-101';
const TANKER = env.TANKER_ID || 'CIT-12';
const TOPIC = (env.MQTT_TOPIC || 'lab/liquid01').replace(/\/$/, '');
const MIN_INTERVAL_MS = Math.max(0, Number(env.MIN_INTERVAL_S ?? 5)) * 1000;
const CHECK = process.argv.includes("--check");
const MQTT_URL = env.MQTT_URL;

if (!MQTT_URL) {
  console.error('MQTT_URL manquant (ex. mqtts://192.168.1.50:8883). Voir l’en-tête de scripts/mqtt-bridge.mjs.');
  process.exit(1);
}

// TLS: verify the broker unless explicitly told not to.
const tls = {};
if (MQTT_URL.startsWith('mqtts:')) {
  if (env.MQTT_CA) {
    tls.ca = readFileSync(env.MQTT_CA);
    if (env.MQTT_SKIP_HOSTNAME === '1') tls.checkServerIdentity = () => undefined;
  } else if (env.MQTT_INSECURE === '1') {
    tls.rejectUnauthorized = false;
    console.warn('⚠ MQTT_INSECURE=1 : le certificat du broker n’est pas vérifié.');
  } else {
    console.error('MQTT_CA manquant : donnez le ca.crt du broker (ou MQTT_INSECURE=1 pour un essai de labo).');
    process.exit(1);
  }
}

// seq: per-device counter that keeps increasing across restarts (same scheme as iot-device-sim.mjs).
let counter = Date.now() * 10;
const nextSeq = () => ++counter;
const day = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');
const prefix = () => env.SAMPLE_PREFIX || `SMP-${day()}-LIQ01`;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** Physical ranges accepted by the platform (backend/api/src/platform/platform.types.ts, RANGES). */
const RANGES = { ph: [0, 14], conductivity: [0, 25], temperature: [-5, 95] };

/** One MQTT reading → one contract-v2 measurement record (or null if the message is unusable). */
function toRecord(msg) {
  const ph = num(msg.ph), t = num(msg.temperature_c), ec = num(msg.conductivity_mS_cm);
  if (ph === null && t === null && ec === null) return null;
  // The sketch falls back to 25 °C when the DS18B20 is missing, reports ph_ok=false without a pH probe and
  // ec_ok=false when the EC signal is too weak (probe out of the liquid): those become sensor_unavailable /
  // acquisition_error with a null value, never real readings. A value outside the platform's physical range
  // (or a pH stuck on the sketch's 0/14 clamp) is flagged acquisition_error instead of making the whole
  // record invalid, so the other readings of the sample are kept.
  const reading = (quantity, value, unit, ok, okStatus = 'sensor_unavailable') => {
    if (!ok || value === null) return { quantity, value: null, unit, status: okStatus };
    const [lo, hi] = RANGES[quantity];
    const clamped = quantity === 'ph' && (value <= 0 || value >= 14);
    if (value < lo || value > hi || clamped) return { quantity, value: null, unit, status: 'acquisition_error' };
    return { quantity, value: Math.round(value * 1000) / 1000, unit, status: 'valid' };
  };
  const readings = [
    reading('ph', ph, 'pH', msg.ph_ok !== false),
    reading('conductivity', ec, 'mS/cm', msg.ec_ok !== false, 'acquisition_error'),
    reading('temperature', t, '°C', msg.temp_ok !== false),
  ];
  const seq = nextSeq();
  return {
    schemaVersion: 2,
    source: 'physical_iot',
    deviceId: DEVICE.id,
    seq,
    type: 'measurement',
    assetTag: ASSET,
    eventTime: new Date().toISOString(), // the sketch has no clock: time of reception at the bridge
    payload: {
      sampleId: `${prefix()}-${String(seq).slice(-6)}`,
      tankerId: TANKER,
      status: readings.every((r) => r.status === 'valid') ? 'valid' : readings.some((r) => r.status === 'acquisition_error') ? 'acquisition_error' : 'sensor_unavailable',
      readings,
    },
  };
}

// Delivery: in order, one at a time. Network error or 5xx → retried later with the same seq (idempotent);
// 201 delivered and 409 duplicate are done; 422 is kept by the platform and logged here; 401 stops the bridge.
const queue = [];
const MAX_QUEUE = 500;
let sending = false;

async function post(record) {
  const res = await fetch(`${API}/api/v1/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': DEVICE.id, 'X-Device-Key': DEVICE.key },
    body: JSON.stringify(record),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function drain() {
  if (sending) return;
  sending = true;
  try {
    while (queue.length) {
      const rec = queue[0];
      let r;
      try {
        r = await post(rec);
      } catch (e) {
        console.error(`API injoignable (${API}) : ${e.message} — nouvel essai dans 5 s (${queue.length} en attente)`);
        setTimeout(drain, 5000);
        return;
      }
      if (r.status >= 500) {
        console.error(`${r.status} stockage indisponible — nouvel essai dans 5 s (${queue.length} en attente)`);
        setTimeout(drain, 5000);
        return;
      }
      queue.shift();
      if (r.status === 401) {
        console.error(`401 : appareil ${DEVICE.id} refusé (ESP_ID / ESP_KEY, PLATFORM_DEVICES). Arrêt.`);
        process.exit(1);
      }
      const v = (q) => rec.payload.readings.find((x) => x.quantity === q)?.value ?? '—';
      console.log(`${r.status} ${r.body.outcome ?? ''} seq ${rec.seq} · pH ${v('ph')} · ${v('conductivity')} mS/cm · ${v('temperature')} °C${r.body.status ? ` · ${r.body.status}` : ''}`);
      for (const reason of r.body.reasons ?? []) console.log(`     · ${reason}`);
    }
  } finally {
    sending = false;
  }
}

// ── "power on" ──
const POWER_ON = /^power[\s_-]?on$/i;
/** True for "power on" in plain text or as any string value of a JSON object ({"status":"power on"}…). */
function isPowerOn(text) {
  const clean = text.replace(/^"|"$/g, '').trim();
  if (POWER_ON.test(clean)) return true;
  try {
    const j = JSON.parse(text);
    return !!j && typeof j === 'object' && Object.values(j).some((v) => typeof v === 'string' && POWER_ON.test(v.trim()));
  } catch {
    return false;
  }
}
let powerOnSent = false; // the platform decides "first time ever"; this only avoids re-posting within one run
async function forwardPowerOn() {
  if (powerOnSent) return;
  powerOnSent = true;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${API}/api/v1/iot/power-on`, {
        method: 'POST',
        headers: { 'X-Device-Id': DEVICE.id, 'X-Device-Key': DEVICE.key },
      });
      const body = await res.json().catch(() => ({}));
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) {
        console.error(`power on refusé (${res.status}) : ${body.message ?? ''}`);
        return;
      }
      console.log(body.triggered
        ? `ESP32 power on → premier démarrage : scénario ${body.command?.scenarioId} (anomalie de l'échangeur) lancé dans le jumeau 3D`
        : `ESP32 power on → ignoré : le premier power on a déjà été reçu le ${body.firedAt}`);
      return;
    } catch (e) {
      console.error(`power on : API injoignable (${e.message}) — nouvel essai dans 5 s`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

let lastForward = 0;
const client = mqtt.connect(MQTT_URL, {
  username: env.MQTT_USER,
  password: env.MQTT_PASS,
  clientId: env.MQTT_CLIENT_ID || `milkscan-bridge-${Math.random().toString(16).slice(2, 8)}`,
  reconnectPeriod: 5000,
  connectTimeout: 10_000,
  ...tls,
});

client.on('connect', () => {
  console.log(CHECK ? `MQTT connecté (${MQTT_URL}) · en attente d'une mesure sur ${TOPIC}/data…` : `MQTT connecté (${MQTT_URL}) → ${API} en tant que ${DEVICE.id} · ${TOPIC}/data`);
  client.subscribe([`${TOPIC}/#`], { qos: 1 }, (err) => err && console.error(`abonnement refusé : ${err.message}`));
});
client.on('reconnect', () => console.log('MQTT : reconnexion…'));
let closing = false;
client.on('error', (e) => !closing && console.error(`MQTT : ${e.message}`));

client.on('message', (topic, buf) => {
  const text = buf.toString('utf8').trim();
  const powerOn = isPowerOn(text);
  if (powerOn) {
    console.log(`ESP32 power on sur ${topic} : ${text.slice(0, 120)}`);
    if (!CHECK) void forwardPowerOn();
    // {"message":"power on"} alone: nothing else to do; with readings in the same JSON, they are still forwarded
    if (!topic.endsWith('/data')) return;
  }
  if (topic.endsWith('/status')) {
    console.log(`ESP32 ${text}`);
    return;
  }
  if (!topic.endsWith('/data')) return; // other sub-topics: only "power on" is used
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    if (powerOn) return; // plain-text "power on"
    console.error(`message ignoré (JSON illisible) : ${text.slice(0, 120)}`);
    return;
  }
  if (CHECK) {
    console.log(`Message reçu sur ${topic} : ${text}`);
    console.log('Connexion au broker et format OK. Lancez maintenant : npm run iot:mqtt-bridge');
    closing = true;
    client.end(false, () => process.exit(0));
    return;
  }
  const now = Date.now();
  if (MIN_INTERVAL_MS && now - lastForward < MIN_INTERVAL_MS) return;
  const rec = toRecord(msg);
  if (!rec && powerOn) return;
  if (!rec) {
    console.error(`message ignoré (ni pH, ni conductivité, ni température) : ${text.slice(0, 120)}`);
    return;
  }
  lastForward = now;
  if (typeof msg.liquid === 'string') console.log(`     liquide reconnu par l'ESP32 : ${msg.liquid}${typeof msg.confidence === 'number' ? ` (${msg.confidence} %)` : ''}`);
  if (queue.length >= MAX_QUEUE) console.error(`file pleine (${MAX_QUEUE}) : la plus ancienne mesure est abandonnée`), queue.shift();
  queue.push(rec);
  drain();
});

const stop = () => { closing = true; client.end(false, () => process.exit(0)); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
