"use client";

import type { ReactNode } from "react";
import type { ReleaseStatus, StageStatus } from "../../_lib/types";

export function Btn({
  children,
  onClick,
  disabled,
  tone = "default",
  className = "",
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "default" | "primary" | "ok" | "warn" | "danger" | "ghost";
  className?: string;
  title?: string;
}) {
  const tones: Record<string, string> = {
    default: "border-ink/25 bg-cream text-ink hover:bg-[#e2e5e8]",
    primary: "border-[#1c1f23] bg-[#1c1f23] text-white hover:bg-[#1c1f23]",
    ok: "border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-500",
    warn: "border-[#5d636b] bg-[#5d636b] text-white hover:bg-[#5d636b]",
    danger: "border-red-500 bg-red-600 text-white hover:bg-red-500",
    ghost: "border-transparent bg-transparent text-ink/80 hover:bg-cream",
  };
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-[15px] font-medium transition disabled:cursor-not-allowed disabled:opacity-35 ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-ink/10 px-4 py-3.5">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink/60">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export function KV({ k, v, tone }: { k: string; v: ReactNode; tone?: "ok" | "warn" | "alarm" | "info" }) {
  const c = tone === "ok" ? "text-[#1e7b34]" : tone === "warn" ? "text-[#1c1f23]" : tone === "alarm" ? "text-[#b42318]" : tone === "info" ? "text-[#1c1f23]" : "text-ink";
  return (
    <div className="flex items-baseline justify-between gap-2 py-1 text-[15px]">
      <span className="text-ink/68">{k}</span>
      <span className={`text-right font-mono ${c}`}>{v}</span>
    </div>
  );
}

export function Badge({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "ok" | "warn" | "alarm" | "info" }) {
  const t: Record<string, string> = {
    default: "border-ink/25 bg-cream text-ink/90",
    ok: "border-emerald-500/60 bg-emerald-500/15 text-[#1e7b34]",
    warn: "border-[#5d636b]/60 bg-[#5d636b]/15 text-[#1c1f23]",
    alarm: "border-red-500/60 bg-red-500/15 text-[#b42318]",
    info: "border-[#1c1f23]/60 bg-[#1c1f23]/15 text-[#1c1f23]",
  };
  return <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[13px] font-semibold ${t[tone]}`}>{children}</span>;
}

export const releaseTone = (r: ReleaseStatus | null | undefined) => (r === "LIBÉRÉ" ? "ok" : r === "REJETÉ" ? "alarm" : "warn");
export const releaseLabel = (r: ReleaseStatus) => (r === "EN_ATTENTE" ? "EN ATTENTE" : r);

export const stageTone = (s: StageStatus) =>
  s === "done" ? "ok" : s === "active" ? "info" : s === "blocked" ? "alarm" : s === "warning" ? "warn" : "default";

export const SimulatedNote = ({ className = "" }: { className?: string }) => (
  <p className={`text-[11px] leading-snug text-[#1c1f23]/80 ${className}`}>
    Données simulées — démonstration pédagogique. Ni automate certifié, ni pasteurisateur homologué, ni système de sécurité. Les capteurs n&apos;établissent pas la sécurité microbiologique.
  </p>
);

export const fmt = (v: number | null | undefined, d = 1, unit = "") => (v === null || v === undefined || Number.isNaN(v) ? "—" : `${v.toFixed(d)}${unit ? " " + unit : ""}`);
