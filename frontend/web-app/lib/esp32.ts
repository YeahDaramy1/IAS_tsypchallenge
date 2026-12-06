"use client";

import { useSyncExternalStore } from "react";
import { milkOk } from "@/lib/milkRule";

export type EspReading = {
  ph: number | null;
  temperature_c: number | null;
  conductivity_mS_cm: number | null;
  ph_ok: boolean;
  temp_ok: boolean;
  ec_ok: boolean;
  milk_ok: boolean | null;
  reason: string | null;
  sample: number | null;
};
export type EspLive = {
  fetchedAt: string | null;
  stale: boolean;
  source: string;
  reading: EspReading | null;
  errors: { esp32?: string };
};
export type EspPoint = { t: number; ph: number | null; ec: number | null; temp: number | null; ok: boolean | null };
export type EspState = { data: EspLive | null; error: string | null; history: EspPoint[] };

const POLL_MS = 1000;
const MAX_POINTS = 600; // 10 minutes at one reading per second

/*
 * One poller for the whole app (all components share it), started while at least one component listens.
 * The history lives in memory: it survives page changes inside the app, not a reload.
 */
const INITIAL: EspState = { data: null, error: null, history: [] };
let state: EspState = INITIAL;
const listeners = new Set<() => void>();
let generation = 0;
let timer: number | undefined;

function emit(next: EspState) {
  state = next;
  listeners.forEach((l) => l());
}

async function poll(gen: number) {
  try {
    const res = await fetch("/api/esp32", { cache: "no-store" });
    const data = (await res.json()) as EspLive;
    if (gen !== generation) return;
    let history = state.history;
    const r = data.reading;
    const t = data.fetchedAt ? Date.parse(data.fetchedAt) : NaN;
    if (!data.stale && r && Number.isFinite(t) && t !== history[history.length - 1]?.t) {
      const point: EspPoint = {
        t,
        ph: r.ph,
        ec: r.conductivity_mS_cm,
        temp: r.temperature_c,
        ok: r.milk_ok ?? milkOk(r.ph, r.conductivity_mS_cm),
      };
      history = [...history.slice(-(MAX_POINTS - 1)), point];
    }
    emit({ data, error: null, history });
  } catch (e) {
    if (gen !== generation) return;
    emit({ ...state, error: (e as Error).message });
  }
  if (gen === generation) timer = window.setTimeout(() => void poll(gen), POLL_MS); // next poll after this one finishes
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) void poll(++generation);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      generation++;
      window.clearTimeout(timer);
    }
  };
}

/** Live ESP32 reading (polled every second) and the readings received since the app was opened. */
export function useEsp32Live(): EspState {
  return useSyncExternalStore(subscribe, () => state, () => INITIAL);
}

export function age(iso: string | null) {
  if (!iso) return "jamais";
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 2 ? "à l’instant" : s < 60 ? `il y a ${s} s` : `il y a ${Math.round(s / 60)} min`;
}
