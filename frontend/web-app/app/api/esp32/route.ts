/**
 * GET /api/esp32 — latest reading of the milk-check ESP32 (HTTP endpoint on the board, /data).
 *
 * Read on the server (the board is on the local network). Several browsers polling every second share one request to
 * the board: a request in flight is reused and a result younger than 800 ms is served from memory. When the board
 * is slow or unreachable, the last good reading is returned with `stale: true`.
 *
 * The verdict (normal / abnormal milk) and its reason are computed here from the readings with the web app's rule
 * (lib/milkRule.ts), so the page always matches the ranges it displays, whatever sketch the board runs. The pH probe is not accurate enough for the milk-analysis model's ranges
 * (6.6–6.8), which flagged every sample as abnormal.
 *
 * env: ESP32_DATA_URL (http://10.104.20.253/data)
 */

import { milkOk, milkReason } from "@/lib/milkRule";

const ESP_URL = process.env.ESP32_DATA_URL ?? "http://10.104.20.253/data";

type Reading = {
  ph: number | null;
  temperature_c: number | null;
  conductivity_mS_cm: number | null;
  ph_ok: boolean;
  temp_ok: boolean;
  ec_ok: boolean;
  milk_ok: boolean | null; // null: board running an older sketch without the milk check
  reason: string | null;
  sample: number | null;
};

type Result = {
  fetchedAt: string | null; // when the board last answered
  stale: boolean;
  source: string;
  reading: Reading | null;
  errors: { esp32?: string };
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** First defined value among the board's field names (current short names first, older long names after). */
const pick = (j: Record<string, unknown>, ...keys: string[]) => keys.map((k) => j[k]).find((v) => v !== undefined);

/**
 * Board JSON, current sketch: {"ph","temp","con","liq","milk","why","phok","tok","ecok","n","age","msg"}.
 * Older sketch (still accepted): {"ph","temperature_c","conductivity_mS_cm","ph_ok","temp_ok","ec_ok","sample"}.
 */
function parse(j: Record<string, unknown>): Reading {
  const phOk = pick(j, "phok", "ph_ok") !== false;
  const tOk = pick(j, "tok", "temp_ok") !== false;
  const ecOk = pick(j, "ecok", "ec_ok") !== false;
  const ph = phOk ? num(j.ph) : null;
  // ecok=false: the conductivity probe is out of the liquid (signal too weak), not a measurement
  const ec = ecOk ? num(pick(j, "con", "conductivity_mS_cm")) : null;
  return {
    ph,
    temperature_c: tOk ? num(pick(j, "temp", "temperature_c")) : null,
    conductivity_mS_cm: ec,
    ph_ok: phOk,
    temp_ok: tOk,
    ec_ok: ecOk,
    milk_ok: milkOk(ph, ec),
    reason: milkReason(ph, ec),
    sample: num(pick(j, "n", "sample")),
  };
}

let last: Result | null = null;
let lastAt = 0;
let inflight: Promise<Result> | null = null;

async function refresh(): Promise<Result> {
  try {
    const res = await fetch(ESP_URL, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const reading = parse((await res.json()) as Record<string, unknown>);
    last = { fetchedAt: new Date().toISOString(), stale: false, source: ESP_URL, reading, errors: {} };
  } catch (e) {
    const msg = e instanceof Error && e.name === "TimeoutError" ? "l'ESP32 ne répond pas (délai dépassé)" : `ESP32 injoignable : ${(e as Error).message}`;
    last = last
      ? { ...last, stale: true, errors: { esp32: msg } }
      : { fetchedAt: null, stale: true, source: ESP_URL, reading: null, errors: { esp32: msg } };
  }
  lastAt = Date.now();
  return last;
}

export async function GET(req: Request) {
  void req; // per-request handler: never prerendered or cached
  if (last && Date.now() - lastAt < 800) return Response.json(last);
  inflight ??= refresh().finally(() => {
    inflight = null;
  });
  return Response.json(await inflight);
}
