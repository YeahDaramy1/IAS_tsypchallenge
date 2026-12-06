"use client";

import { useEffect, useState } from "react";

/**
 * Latest measurement from the reception prototype (ESP32 pH / conductivity / temperature) as stored by the
 * platform (source physical_iot, asset TRK-101, sent through the MQTT bridge or directly).
 */
export interface ProbeReading {
  deviceId: string;
  seq: number;
  eventTime: string;
  ph: number | null;
  ec25: number | null; // mS/cm, compensated to 25 °C by the sketch
  temp: number | null; // °C
  status: string; // valid | sensor_unavailable | incomplete…
}

const API = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");
/** A reading older than this is shown as "no recent measurement" and not used by the 3D twin. */
export const PROBE_FRESH_MS = 90_000;

type Raw = {
  deviceId: string;
  seq: number;
  eventTime: string;
  status: string;
  payload?: { status?: string; readings?: { quantity: string; value: number | null; status?: string }[] };
};

export async function fetchLatestProbe(asset = "TRK-101"): Promise<ProbeReading | null> {
  const res = await fetch(`${API}/api/v1/events?source=physical_iot&type=measurement&asset=${encodeURIComponent(asset)}&limit=10`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = (await res.json()) as Raw[];
  const now = Date.now();
  // Invalid records are kept by the platform but never used; a future timestamp is invalid by definition.
  const e = list.find((x) => x.status !== "invalid" && Date.parse(x.eventTime) <= now + 5_000);
  if (!e) return null;
  const v = (q: string) => {
    const r = e.payload?.readings?.find((x) => x.quantity === q);
    // Only valid readings are shown or used: a dry probe or a saturated value is not a measurement.
    return r && r.value !== null && (r.status ?? "valid") === "valid" ? r.value : null;
  };
  return { deviceId: e.deviceId, seq: e.seq, eventTime: e.eventTime, ph: v("ph"), ec25: v("conductivity"), temp: v("temperature"), status: e.payload?.status ?? e.status };
}

/** Polls the latest prototype measurement. `fresh` is false when it is older than PROBE_FRESH_MS. */
export function useLatestProbe(intervalMs = 5000) {
  const [reading, setReading] = useState<ProbeReading | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const r = await fetchLatestProbe();
        if (stop) return;
        setReading(r);
        setError(null);
      } catch (e) {
        if (!stop) setError((e as Error).message);
      }
      if (!stop) setNow(Date.now());
    };
    void load();
    const h = window.setInterval(load, intervalMs);
    return () => {
      stop = true;
      window.clearInterval(h);
    };
  }, [intervalMs]);
  const ageMs = reading ? now - Date.parse(reading.eventTime) : null;
  return { reading, error, ageMs, fresh: ageMs !== null && ageMs <= PROBE_FRESH_MS };
}

export const fmtAge = (ms: number | null) => {
  if (ms === null) return "—";
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `il y a ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} j`;
};
