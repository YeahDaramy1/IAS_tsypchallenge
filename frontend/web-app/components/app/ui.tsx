"use client";

import type { ReactNode } from "react";
import { AppReveal } from "./Reveal";

/* Shared visual primitives of the dashboard app (landing-page system). */

export type Tone = "ok" | "warn" | "alarm" | "default";

export function Dot({ t, ping = false }: { t: Tone; ping?: boolean }) {
  const cls = { ok: "bg-[#0369a1]", alarm: "bg-[#c4373d]", warn: "border border-ink/60", default: "bg-ink/10" }[t];
  return <span aria-hidden className={`inline-block size-[6px] shrink-0 ${cls} ${ping && t !== "warn" ? "app-ping" : ""}`} />;
}

export const Label = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <p className={`font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68 ${className}`}>{children}</p>
);

export function Panel({ title, meta, children, className = "", delay = 0, flush = false }: { title: string; meta?: ReactNode; children: ReactNode; className?: string; delay?: number; flush?: boolean }) {
  return (
    <AppReveal delay={delay} className={`min-w-0 ${className}`}>
      <section className="app-panel h-full min-w-0 overflow-hidden border border-ink/[0.11] bg-[#ffffff]">
        <header className="flex items-baseline justify-between gap-3 border-b border-ink/[0.11] px-4 py-3">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68">{title}</h2>
          {meta != null && <span className="font-mono text-[11px] tabular-nums text-ink/55">{meta}</span>}
        </header>
        <div className={flush ? "" : "p-4"}>{children}</div>
      </section>
    </AppReveal>
  );
}

export function Status({ t, children, ping = false }: { t: Tone; children: ReactNode; ping?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 border border-ink/12 bg-white/80 px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-ink/80">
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
      ? "border-ink/48 text-ink"
      : source === "simulation_3d"
        ? "border-[#0369a1]/70 text-[#5b7fc4]"
        : source === "dmz_tag"
          ? "border-dashed border-ink/42 text-ink/80"
          : "border-ink/18 text-ink/68";
  return <span className={`inline-flex shrink-0 border px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.12em] ${cls}`}>{SOURCE_LABEL[source] ?? source}</span>;
}

/** IoT status vocabulary → tone. */
export const QUALITY_TONE: Record<string, Tone> = { valid: "ok", invalid: "alarm", incomplete: "warn", sensor_unavailable: "alarm", uncalibrated: "warn", acquisition_error: "alarm" };

export const inputCls =
  "w-full border border-ink/12 bg-ink/[0.024] px-3 py-2 text-[13.5px] text-ink outline-none transition focus:border-[#0369a1] focus:shadow-[0_0_0_1px_#0369a1] [color-scheme:light]";
export const buttonCls =
  "inline-flex items-center justify-center gap-2 rounded-md bg-dairy px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-dairy-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dairy focus-visible:ring-offset-2 disabled:cursor-progress disabled:opacity-60";

export const fmtTime = (v: string | null | undefined) => (v ? new Date(v).toLocaleTimeString("fr-FR") : "—");
export const fmtDateTime = (v: string | null | undefined) => (v ? new Date(v).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");
