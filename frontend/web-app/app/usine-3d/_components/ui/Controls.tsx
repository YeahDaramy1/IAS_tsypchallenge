"use client";

import { CheckCircle2, Droplets, OctagonX, Pause, Play, Power, RotateCcw, Settings2, XCircle } from "lucide-react";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import Link from "next/link";
import type { ReactNode } from "react";
import { CIP_PHASES, STORAGE_TANKS, cipBlockReason, cipProgress } from "../../_lib/engine";
import { STAGES, clock } from "../../_lib/scenarios";
import { useSim } from "../../_lib/store";
import type { SimState } from "../../_lib/types";
import { BatchResults } from "./BatchResults";
import { fmt, stageTone } from "./common";

export function statusInfo(s: SimState): { label: string; tone: "ok" | "warn" | "alarm" | "info" | "default" } {
  if (s.emergency) return { label: "Arrêt d'urgence", tone: "alarm" };
  if (s.finished) return { label: "Terminé", tone: "ok" };
  if (s.cip.active) return { label: "Nettoyage", tone: "info" };
  if (!s.started) return { label: "Prêt", tone: "default" };
  if (s.paused) return { label: "En pause", tone: "warn" };
  switch (s.proc.status) {
    case "stalled":
      return { label: "Arrêté (condition)", tone: "warn" };
    case "hold":
      return { label: "En attente", tone: "warn" };
    case "blocked":
      return { label: "Bloqué", tone: "alarm" };
    case "diverting":
      return { label: "Dérivation", tone: "alarm" };
    default:
      return { label: "En marche", tone: "ok" };
  }
}

const PILL: Record<string, string> = {
  default: "border-[#c9cdd2] bg-white text-[#1c1f23]",
  ok: "border-[#1e7b34] bg-white text-[#1e7b34]",
  warn: "border-[#c9cdd2] bg-white text-[#1c1f23]",
  alarm: "border-[#b42318] bg-[#b42318] text-white",
  info: "border-[#c9cdd2] bg-white text-[#1c1f23]",
};

export function StatusPill({ sim }: { sim: SimState }) {
  const st = statusInfo(sim);
  return (
    <span className={`inline-flex items-center gap-2 rounded-md border-2 px-3 py-1 text-[15px] font-semibold ${PILL[st.tone]}`}>
      {st.tone === "ok" ? <span className="h-2.5 w-2.5 rounded-full bg-[#1e7b34]" /> : null}
      {st.label}
    </span>
  );
}

/** Large, plain button for the main actions (at least 56 px tall, 17 px text). */
export function BigBtn({
  children,
  onClick,
  tone = "default",
  disabled,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "go" | "stop" | "danger" | "default" | "blue";
  disabled?: boolean;
  title?: string;
}) {
  const t: Record<string, string> = {
    go: "border-[#1e7b34] bg-[#1e7b34] text-white hover:bg-[#17632a]",
    stop: "border-[#b42318] bg-white text-[#b42318] hover:bg-[#fdf1f0]",
    danger: "border-[#b42318] bg-[#b42318] text-white hover:bg-[#931c13]",
    blue: "border-[#1c1f23] bg-[#1c1f23] text-white hover:bg-[#33383f]",
    default: "border-[#9aa0a6] bg-white text-[#1c1f23] hover:bg-[#eceef0]",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`flex min-h-14 w-full items-center justify-center gap-2.5 rounded-md border-2 px-4 py-3 text-[17px] font-semibold leading-snug transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1c1f23]/40 disabled:cursor-not-allowed ${disabled ? "border-[#c9cdd2] bg-[#e7e9eb] text-[#8a9096]" : t[tone]}`}
    >
      {children}
    </button>
  );
}

export function TopBar() {
  const sim = useSim((s) => s.sim);
  const setUI = useSim((s) => s.setUI);
  return (
    <header className="flex h-16 shrink-0 items-center gap-4 border-b border-[#c9cdd2] bg-[#f2f3f4] px-5">
      <Link href="/" className="flex items-center gap-2.5 text-ink hover:text-[#1c1f23]" title="Accueil">
        
        <span className="text-[19px] font-bold">Usine 3D</span>
      </Link>
      <StatusPill sim={sim} />
      <span className="font-mono text-[16px] text-[#3b4047]" title="Heure simulée">
        {clock(sim.time)}
      </span>
      <span className="hidden text-[14px] text-[#5d636b] md:inline">Données simulées</span>
      <div className="ms-auto flex items-center gap-3">
        <LanguageSwitcher />
        <Link
          href="/dashboard"
          target="_blank"
          className="inline-flex min-h-11 items-center rounded-md border border-[#9aa0a6] bg-white px-4 text-[16px] font-medium text-[#1c1f23] hover:bg-[#eceef0]"
        >
          Tableau de bord
        </Link>
        <button
          type="button"
          onClick={() => setUI({ optionsOpen: true })}
          className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[#9aa0a6] bg-white px-4 text-[16px] font-medium text-[#1c1f23] hover:bg-[#eceef0]"
        >
          <Settings2 className="h-5 w-5" /> Options
        </button>
      </div>
    </header>
  );
}

/** What the operator should do now: one clear action at a time. */
export function NextAction({ compact = false }: { compact?: boolean }) {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const b = sim.batches[sim.proc.batchIndex];
  const st = sim.proc.stage;
  const cipWhy = cipBlockReason(sim);
  const hint = (t: ReactNode, tone = "text-[#3b4047]") => <p className={`text-[16px] leading-snug ${tone}`}>{t}</p>;
  const cleaning =
    sim.line === "à nettoyer" && !cipWhy ? (
      <BigBtn tone="default" onClick={a.startCleaning}>
        <Droplets className="h-5 w-5" /> Nettoyer la ligne (NEP)
      </BigBtn>
    ) : null;

  if (sim.emergency)
    return (
      <div className="space-y-3">
        {hint("Arrêt d'urgence actif. Réarmez, puis reprenez.", "text-[#b42318]")}
        <BigBtn tone="blue" onClick={a.rearm}>
          <Power className="h-5 w-5" /> Réarmer
        </BigBtn>
      </div>
    );

  if (sim.cip.active)
    return (
      <div className="space-y-3">
        {hint(
          <>
            Nettoyage en cours : phase {sim.cip.phase + 1}/{CIP_PHASES.length}, {CIP_PHASES[sim.cip.phase].label}.
          </>,
        )}
        <div className="h-2.5 overflow-hidden rounded-sm bg-[#dfe2e5]" role="progressbar" aria-valuenow={Math.round(cipProgress(sim) * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-[#1c1f23]" style={{ width: `${Math.round(cipProgress(sim) * 100)}%` }} />
        </div>
        {sim.paused ? (
          <BigBtn tone="go" onClick={a.resume}>
            <Play className="h-5 w-5" /> Reprendre
          </BigBtn>
        ) : (
          <BigBtn onClick={a.pause}>
            <Pause className="h-5 w-5" /> Pause
          </BigBtn>
        )}
      </div>
    );

  if (sim.finished)
    return (
      <div className="space-y-3">
        {hint("Production terminée. Vous pouvez recommencer.")}
        <BatchResults batches={sim.batches} />
        {cleaning}
        <BigBtn tone="blue" onClick={a.reset}>
          <RotateCcw className="h-5 w-5" /> Recommencer
        </BigBtn>
      </div>
    );

  const waitingDecision = st === 0 && !b.milkscan;
  if (waitingDecision)
    return (
      <div className="space-y-3">
        {hint(<>Le camion de {b.farm} est à quai. Acceptez ou refusez le lait.</>)}
        <div className="rounded-md border-2 border-[#c9cdd2] bg-white px-3 py-2.5">
          <p className="text-[14px] text-[#5d636b]">{b.probe ? "Mesure réelle du prototype ESP32" : "Mesures simulées"}</p>
          <p className="mt-1 font-mono text-[16px] text-[#1c1f23]">
            pH {b.raw.ph.toFixed(2)} · {b.raw.ec25.toFixed(2)} mS/cm · {b.raw.temp.toFixed(1)} °C
          </p>
        </div>
        {sim.line === "à nettoyer" && hint("La ligne n'a pas été nettoyée depuis la dernière production.", "text-[#1c1f23]")}
        {cleaning}
        <BigBtn tone="go" onClick={() => a.milkscanDecision(true)}>
          <CheckCircle2 className="h-6 w-6" /> Accepter le lait
        </BigBtn>
        <BigBtn tone="stop" onClick={() => a.milkscanDecision(false)}>
          <XCircle className="h-6 w-6" /> Refuser le lait
        </BigBtn>
      </div>
    );

  return (
    <div className="space-y-3">
      {!compact && <PendingActions />}
      {!sim.started ? (
        <BigBtn tone="go" onClick={a.start}>
          <Play className="h-5 w-5" /> Démarrer
        </BigBtn>
      ) : sim.paused ? (
        <BigBtn tone="go" onClick={a.resume}>
          <Play className="h-5 w-5" /> Reprendre
        </BigBtn>
      ) : (
        <BigBtn onClick={a.pause}>
          <Pause className="h-5 w-5" /> Pause
        </BigBtn>
      )}
    </div>
  );
}

export function EmergencyButton() {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  if (sim.emergency) return null;
  return (
    <BigBtn tone="danger" onClick={a.emergencyStop} disabled={!sim.started || sim.finished}>
      <OctagonX className="h-5 w-5" /> Arrêt d&apos;urgence
    </BigBtn>
  );
}

export function ControlPanel() {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const b = sim.batches[sim.proc.batchIndex];
  const st = sim.proc.stage;
  const ph = sim.phys;
  const temp =
    st <= 1 ? sim.sensors["TT-101"].value : st === 2 ? ph.holdEndTemp : st <= 4 ? ph.coolerOut : st === 5 ? sim.sensors["TT-601"].value : b.tankId ? sim.tanks[b.tankId].temp : null;
  const msgTone = sim.emergency || sim.proc.status === "blocked" || sim.proc.status === "diverting" ? "text-[#b42318]" : sim.proc.status === "stalled" || sim.proc.status === "hold" ? "text-[#1c1f23]" : "text-[#3b4047]";
  const stepNo = Math.min(7, st + 1);
  return (
    <aside className="flex w-[23rem] shrink-0 flex-col overflow-y-auto border-r border-[#c9cdd2] bg-[#f2f3f4] text-[#1c1f23]">
      <section className="border-b border-[#c9cdd2] px-5 pb-5 pt-5">
        <p className="text-[14px] font-semibold uppercase tracking-[0.06em] text-[#5d636b]">Lot en cours</p>
        <p className="mt-1 text-[22px] font-bold leading-tight">{b.id}</p>
        <p className="text-[16px] text-[#3b4047]">{b.farm} · {b.volumeInitial.toLocaleString("fr-FR")} L</p>
        <p className="mt-4 text-[18px] font-semibold text-[#1c1f23]">
          {sim.cip.active ? "Nettoyage de la ligne" : `Étape ${stepNo} sur 7`}
        </p>
        <p className="text-[18px] font-semibold leading-snug">{sim.cip.active ? "NEP" : STAGES[Math.min(6, st)].name}</p>
        <div className="mt-3 h-2.5 overflow-hidden rounded-sm bg-[#dfe2e5]" aria-hidden>
          <div className="h-full bg-[#1c1f23] transition-[width]" style={{ width: `${Math.round(((st + sim.proc.progress) / 7) * 100)}%` }} />
        </div>
        {sim.started || sim.cip.active ? <p className={`mt-3 text-[16px] leading-snug ${msgTone}`}>{sim.proc.message}</p> : null}
        <p className="mt-2 text-[16px] text-[#3b4047]">
          Température : <span className="font-semibold text-ink">{fmt(temp, 1, "°C")}</span>
        </p>
      </section>

      <section className="space-y-3 border-b border-[#c9cdd2] px-5 py-5">
        <p className="text-[14px] font-semibold uppercase tracking-[0.06em] text-[#5d636b]">À faire maintenant</p>
        <NextAction />
      </section>

      <section className="px-5 py-5">
        <p className="mb-2 text-[14px] font-semibold uppercase tracking-[0.06em] text-[#5d636b]">Étapes</p>
        <ol className="space-y-1">
          {STAGES.map((stg, i) => {
            const s = b.stages[i];
            const tone = stageTone(s);
            const dot = tone === "ok" ? "bg-[#1e7b34]" : tone === "info" ? "bg-[#1c1f23]" : tone === "alarm" ? "bg-[#b42318]" : tone === "warn" ? "bg-[#5d636b]" : "border-2 border-[#9aa0a6]";
            const word = s === "done" ? "Fait" : s === "active" ? "En cours" : s === "blocked" ? "Bloqué" : s === "warning" ? "Attente" : "";
            return (
              <li key={stg.id}>
                <button
                  type="button"
                  onClick={() => a.focusPreset(stg.preset)}
                  title="Montrer cette étape dans la 3D"
                  className={`flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-[16px] hover:bg-[#eceef0] ${i === st && !sim.cip.active ? "bg-[#eceef0] font-semibold" : ""}`}
                >
                  <span className={`h-3 w-3 shrink-0 rounded-full ${dot}`} />
                  <span className="flex-1">
                    {i + 1}. {stg.short}
                  </span>
                  <span className="text-[14px] text-[#5d636b]">{word}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="sticky bottom-0 mt-auto border-t border-[#c9cdd2] bg-[#f2f3f4] px-5 py-4">
        <EmergencyButton />
      </div>
    </aside>
  );
}

/** Situations that need the operator (lab decision, steam fault, choice of tank). */
function PendingActions() {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const b = sim.batches[sim.proc.batchIndex];
  const st = sim.proc.stage;
  const items: ReactNode[] = [];
  if (st === 5 && sim.proc.sub === "hold")
    items.push(
      <div key="l2" className="space-y-2">
        <p className="text-[16px] text-[#1c1f23]">Le lot {b.id} attend le résultat du laboratoire.</p>
        <BigBtn tone="go" onClick={() => a.labDecision2(b.id, true)}>Labo : conforme</BigBtn>
        <BigBtn tone="stop" onClick={() => a.labDecision2(b.id, false)}>Labo : non conforme</BigBtn>
        <BigBtn onClick={a.leaveOnHold}>Laisser en attente</BigBtn>
      </div>,
    );
  if (sim.exchanger === "active")
    items.push(
      <div key="ex" className="space-y-2">
        <p className="text-[16px] font-semibold text-[#b42318]">Alerte échangeur E-301</p>
        <p className="text-[16px] text-[#3b4047]">
          Plaques encrassées et pression inversée : risque de mélange lait cru / lait pasteurisé. La ligne continue : le lait envoyé
          en avant est exposé et le lot sera affecté.
        </p>
        <p className="font-mono text-[15px] text-[#b42318]">{`Lait exposé : ${Math.round(b.pasteurization.exposedVolume).toLocaleString("fr-FR")} L`}</p>
        {!sim.paused && (
          <BigBtn tone="stop" onClick={a.stopForExchanger}>Arrêter la production</BigBtn>
        )}
        <BigBtn tone="blue" onClick={a.clearExchangerFault}>Réparer l&apos;échangeur E-301</BigBtn>
      </div>,
    );
  if (sim.fault === "active")
    items.push(
      <div key="f" className="space-y-2">
        <p className="text-[16px] text-[#b42318]">Panne de vapeur : la température de pasteurisation ne peut pas être tenue.</p>
        <BigBtn tone="blue" onClick={a.clearFault}>Réparer la panne de vapeur</BigBtn>
      </div>,
    );
  if (st <= 4 && (b.filling === "en attente" || sim.proc.sub === "mix"))
    items.push(
      <label key="t" className="block space-y-1.5">
        <span className="text-[16px]">Le lot {b.id} ira dans la cuve :</span>
        <select
          aria-label="Cuve de destination"
          value={b.targetTank ?? ""}
          onChange={(e) => a.setTargetTank(b.id, e.target.value)}
          className="block min-h-12 w-full rounded-md border border-[#9aa0a6] bg-white px-3 text-[16px]"
        >
          {STORAGE_TANKS.map((t) => (
            <option key={t} value={t}>
              {t} {sim.tanks[t].batchId ? `(contient ${sim.tanks[t].batchId})` : "(vide)"}
            </option>
          ))}
        </select>
        {sim.proc.sub === "mix" && <span className="block text-[15px] text-[#b42318]">Cette cuve contient déjà un autre lot : choisissez une cuve vide.</span>}
      </label>,
    );
  if (!items.length) return null;
  const urgent = (st === 5 && sim.proc.sub === "hold") || sim.fault === "active" || sim.exchanger === "active" || sim.proc.sub === "mix";
  return <div className={`space-y-4 rounded-md border-2 p-3 ${urgent ? "border-[#b42318]" : "border-[#c9cdd2]"}`}>{items}</div>;
}
