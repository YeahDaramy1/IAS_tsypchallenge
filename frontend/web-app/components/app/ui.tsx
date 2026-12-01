"use client";

import type { ReactNode } from "react";
import { AppReveal } from "./Reveal";

/* Shared visual primitives of the dashboard app (landing-page system). */

export type Tone = "ok" | "warn" | "alarm" | "default";

export function Dot({ t, ping = false }: { t: Tone; ping?: boolean }) {
  const cls = { ok: "bg-[#2b3bff]", alarm: "bg-[#ff4d5e]", warn: "border border-white/60", default: "bg-white/20" }[t];
  return <span aria-hidden className={`inline-block size-[6px] shrink-0 ${cls} ${ping && t !== "warn" ? "app-ping" : ""}`} />;
}

export const Label = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <p className={`font-mono text-[10px] uppercase tracking-[0.16em] text-white/45 ${className}`}>{children}</p>
);

export function Panel({ title, meta, children, className = "", delay = 0, flush = false }: { title: string; meta?: ReactNode; children: ReactNode; className?: string; delay?: number; flush?: boolean }) {
  return (
    <AppReveal delay={delay} className={`min-w-0 ${className}`}>
      <section className="app-panel h-full min-w-0 overflow-hidden border border-white/[0.08] bg-[#0b0b0d]">
        <header className="flex items-baseline justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/60">{title}</h2>
          {meta != null && <span className="font-mono text-[10px] tabular-nums text-white/35">{meta}</span>}
        </header>
        <div className={flush ? "" : "p-4"}>{children}</div>
      </section>
    </AppReveal>
  );
}

export function Status({ t, children, ping = false }: { t: Tone; children: ReactNode; ping?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/75">
      <Dot t={t} ping={ping} />
      {children}
    </span>
  );
}

/** Source tag, shown everywhere so physical and simulated data are never confused. */
export const SOURCE_LABEL: Record<string, string> = { physical_iot: "IoT physique", simulation_3d: "Simulation 3D", dmz_tag: "DMZ usine", manual: "Saisie manuelle" };
export function SourceTag({ source }: { source: string }) {
  const cls =
    source === "physical_iot"
      ? "border-white/40 text-white"
      : source === "simulation_3d"
        ? "border-[#2b3bff]/70 text-[#9aa4ff]"
        : source === "dmz_tag"
          ? "border-dashed border-white/35 text-white/70"
          : "border-white/15 text-white/55";
  return <span className={`inline-flex shrink-0 border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${cls}`}>{SOURCE_LABEL[source] ?? source}</span>;
}

/** IoT status vocabulary → tone. */
export const QUALITY_TONE: Record<string, Tone> = { valid: "ok", invalid: "alarm", incomplete: "warn", sensor_unavailable: "alarm", uncalibrated: "warn", acquisition_error: "alarm" };

export const inputCls =
  "w-full border border-white/10 bg-white/[0.03] px-3 py-2 text-[13.5px] text-white outline-none transition focus:border-[#2b3bff] focus:shadow-[0_0_0_1px_#2b3bff] [color-scheme:dark]";
export const buttonCls =
  "inline-flex items-center justify-center gap-2 bg-[#2b3bff] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-white transition hover:bg-[#4453ff] disabled:cursor-progress disabled:opacity-60";

export const fmtTime = (v: string | null | undefined) => (v ? new Date(v).toLocaleTimeString("fr-FR") : "—");
export const fmtDateTime = (v: string | null | undefined) => (v ? new Date(v).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");
