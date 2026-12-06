"use client";

import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { EspPoint } from "@/lib/esp32";
import { MILK_RULE } from "@/lib/milkRule";

const axis = {
  stroke: "rgba(23,37,54,0.45)",
  fontSize: 11,
  fontFamily: "var(--font-plex-mono)",
  tickLine: false,
  axisLine: { stroke: "rgba(23,37,54,0.12)" },
};
const grid = "rgba(23,37,54,0.06)";
const clock = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

type Series = { key: "ph" | "ec"; title: string; unit: string; digits: number; range: { min: number; max: number }; domain: [number, number] };

const SERIES: Record<"ph" | "ec", Series> = {
  ph: { key: "ph", title: "Courbe du pH", unit: "", digits: 2, range: MILK_RULE.ph, domain: [3, 8] },
  ec: { key: "ec", title: "Courbe de la conductivité", unit: "mS/cm", digits: 2, range: MILK_RULE.ec, domain: [0, 8] },
};

/** One live curve with the normal-milk band shaded in green. Values outside the domain stretch it. */
export function MilkChart({ kind, history, height = 220 }: { kind: "ph" | "ec"; history: EspPoint[]; height?: number }) {
  const s = SERIES[kind];
  const values = history.map((p) => p[kind]).filter((v): v is number => v !== null);
  const lo = Math.min(s.domain[0], ...values.map((v) => Math.floor(v - 0.5)));
  const hi = Math.max(s.domain[1], ...values.map((v) => Math.ceil(v + 0.5)));
  const last = values[values.length - 1];
  return (
    <figure className="border border-ink/[0.11] bg-[#ffffff]">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink/[0.11] px-4 py-3">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68">{s.title}</span>
        <span className="text-[13px] text-ink/68">
          Zone verte : lait normal ({`${s.range.min.toLocaleString("fr-FR")} – ${s.range.max.toLocaleString("fr-FR")} ${s.unit}`.trim()})
          {last !== undefined ? (
            <>
              {" "}· dernière : <span className="font-semibold tabular-nums text-ink">{last.toFixed(s.digits)}</span>
            </>
          ) : null}
        </span>
      </figcaption>
      <div className="px-2 pb-2 pt-3" style={{ height }}>
        {history.length < 2 ? (
          <p className="grid h-full place-items-center text-[14px] text-ink/55">La courbe apparaît après quelques mesures de l’ESP32…</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid stroke={grid} vertical={false} />
              <ReferenceArea y1={s.range.min} y2={s.range.max} fill="#1e7b34" fillOpacity={0.09} stroke="#1e7b34" strokeOpacity={0.35} strokeDasharray="4 4" ifOverflow="extendDomain" />
              <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={clock} minTickGap={48} {...axis} />
              <YAxis domain={[lo, hi]} allowDataOverflow={false} {...axis} />
              <Tooltip
                labelFormatter={(t) => clock(Number(t))}
                formatter={(v) => [typeof v === "number" ? `${v.toFixed(s.digits)} ${s.unit}`.trim() : "—", s.key === "ph" ? "pH" : "Conductivité"]}
                contentStyle={{ background: "#ffffff", border: "1px solid rgba(23,37,54,0.12)", borderRadius: 0, fontSize: 12, fontFamily: "var(--font-plex-mono)" }}
              />
              <Line dataKey={s.key} stroke="#075985" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </figure>
  );
}
