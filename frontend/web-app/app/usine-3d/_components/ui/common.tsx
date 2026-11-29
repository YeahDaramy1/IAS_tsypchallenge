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
    default: "border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700",
    primary: "border-sky-500 bg-sky-600 text-white hover:bg-sky-500",
    ok: "border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-500",
    warn: "border-amber-500 bg-amber-600 text-white hover:bg-amber-500",
    danger: "border-red-500 bg-red-600 text-white hover:bg-red-500",
    ghost: "border-transparent bg-transparent text-slate-300 hover:bg-slate-800",
  };
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded border px-2 py-1 text-xs font-semibold tracking-wide transition disabled:cursor-not-allowed disabled:opacity-35 ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-slate-800 px-3 py-2.5">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export function KV({ k, v, tone }: { k: string; v: ReactNode; tone?: "ok" | "warn" | "alarm" | "info" }) {
  const c = tone === "ok" ? "text-emerald-300" : tone === "warn" ? "text-amber-300" : tone === "alarm" ? "text-red-300" : tone === "info" ? "text-sky-300" : "text-slate-100";
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5 text-xs">
      <span className="text-slate-400">{k}</span>
      <span className={`text-right font-mono ${c}`}>{v}</span>
    </div>
  );
}

export function Badge({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "ok" | "warn" | "alarm" | "info" }) {
  const t: Record<string, string> = {
    default: "border-slate-600 bg-slate-800 text-slate-200",
    ok: "border-emerald-500/60 bg-emerald-500/15 text-emerald-300",
    warn: "border-amber-500/60 bg-amber-500/15 text-amber-300",
    alarm: "border-red-500/60 bg-red-500/15 text-red-300",
    info: "border-sky-500/60 bg-sky-500/15 text-sky-300",
  };
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${t[tone]}`}>{children}</span>;
}

export const releaseTone = (r: ReleaseStatus | null | undefined) => (r === "LIBÉRÉ" ? "ok" : r === "REJETÉ" ? "alarm" : "warn");
export const releaseLabel = (r: ReleaseStatus) => (r === "EN_ATTENTE" ? "EN ATTENTE" : r);

export const stageTone = (s: StageStatus) =>
  s === "done" ? "ok" : s === "active" ? "info" : s === "blocked" ? "alarm" : s === "warning" ? "warn" : "default";

export const SimulatedNote = ({ className = "" }: { className?: string }) => (
  <p className={`text-[10px] leading-snug text-amber-300/80 ${className}`}>
    Données simulées — démonstration pédagogique. Ni automate certifié, ni pasteurisateur homologué, ni système de sécurité. Les capteurs n&apos;établissent pas la sécurité microbiologique.
  </p>
);

export const fmt = (v: number | null | undefined, d = 1, unit = "") => (v === null || v === undefined || Number.isNaN(v) ? "—" : `${v.toFixed(d)}${unit ? " " + unit : ""}`);
