"use client";

import { Crosshair, Eye, Factory, Layers, OctagonX, Pause, Play, Power, RotateCcw, Settings2, SkipForward, Tags } from "lucide-react";
import Link from "next/link";
import { useIotLink } from "../../_lib/simCommands";
import { useLink } from "../../_lib/telemetry";
import { CAMERA_PRESETS } from "../../_lib/catalog";
import { STORAGE_TANKS } from "../../_lib/engine";
import { SCENARIOS, STAGES, clock } from "../../_lib/scenarios";
import { useSim } from "../../_lib/store";
import type { SimState } from "../../_lib/types";
import { CleaningButton, MilkScanButtons } from "./ActionButtons";
import { Badge, Btn, KV, Section, fmt, stageTone } from "./common";

export function statusInfo(s: SimState): { label: string; tone: "ok" | "warn" | "alarm" | "info" | "default" } {
  if (s.emergency) return { label: "ARRÊT D'URGENCE", tone: "alarm" };
  if (s.finished) return { label: "TERMINÉ", tone: "ok" };
  if (!s.started) return { label: "PRÊT", tone: "default" };
  if (s.paused) return { label: "PAUSE", tone: "warn" };
  switch (s.proc.status) {
    case "stalled":
      return { label: "ARRÊTÉ (CONDITION)", tone: "warn" };
    case "hold":
      return { label: "EN ATTENTE", tone: "warn" };
    case "blocked":
      return { label: "BLOQUÉ", tone: "alarm" };
    case "diverting":
      return { label: "DÉRIVATION", tone: "alarm" };
    default:
      return { label: "EN MARCHE", tone: "ok" };
  }
}

export function TopBar() {
  const sim = useSim((s) => s.sim);
  const ui = useSim((s) => s.ui);
  const setScenario = useSim((s) => s.setScenario);
  const setUI = useSim((s) => s.setUI);
  const st = statusInfo(sim);
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-slate-800 bg-slate-950 px-3">
      <Link href="/" className="flex items-center gap-2 text-sky-300 hover:text-sky-200" title="Accueil">
        <Factory className="h-5 w-5" />
        <span className="text-sm font-black tracking-wide">MilkScan AI</span>
      </Link>
      <span className="hidden text-xs text-slate-400 2xl:inline">Jumeau numérique 3D — usine de traitement du lait (démonstration)</span>
      <div className="mx-2 h-6 w-px bg-slate-800" />
      <label className="flex items-center gap-2 text-xs text-slate-400">
        Scénario
        <select
          aria-label="Scénario"
          value={sim.scenarioId}
          onChange={(e) => setScenario(Number(e.target.value))}
          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
        >
          {SCENARIOS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <Badge tone={st.tone}>{st.label}</Badge>
      <span className="font-mono text-xs text-slate-300" title="Heure simulée">
        {clock(sim.time)}
      </span>
      <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">DONNÉES SIMULÉES</span>
      <div className="ml-auto flex items-center gap-1">
        <Btn tone={ui.showLabels ? "primary" : "default"} onClick={() => setUI({ showLabels: !ui.showLabels })} title="Afficher / masquer les étiquettes">
          <Tags className="h-3.5 w-3.5" /> Étiquettes
        </Btn>
        <Btn tone={ui.xray ? "primary" : "default"} onClick={() => setUI({ xray: !ui.xray })} title="Cuves transparentes (niveaux visibles)">
          <Eye className="h-3.5 w-3.5" /> Vue transparente
        </Btn>
        <LinkBadge />
        <Btn onClick={() => setUI({ rulesOpen: true })} title="Règle de démonstration et profil de pasteurisation">
          <Settings2 className="h-3.5 w-3.5" /> Règles & profil
        </Btn>
      </div>
    </header>
  );
}

const STAGE_MACHINE = ["TRK-101 (camion à quai)", "P-101 · TK-101", "E-301 · HT-301 · FDV-301", "TK-401 · CH-401", "", "ST-601 (MilkScan 2)", "REL-701"];

export function Sidebar() {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const b = sim.batches[sim.proc.batchIndex];
  const st = sim.proc.stage;
  const ph = sim.phys;
  const temp =
    st <= 1 ? sim.sensors["TT-101"].value : st === 2 ? ph.holdEndTemp : st === 3 ? ph.coolerOut : st === 4 ? ph.coolerOut : st === 5 ? sim.sensors["TT-601"].value : b.tankId ? sim.tanks[b.tankId].temp : null;
  const flow = st === 1 ? ph.receptionFlow : st === 2 ? ph.feedFlow : st === 4 ? ph.storageFlow : 0;
  const status = statusInfo(sim);
  const msgTone = sim.emergency || sim.proc.status === "blocked" || sim.proc.status === "diverting" ? "text-red-300" : sim.proc.status === "stalled" || sim.proc.status === "hold" ? "text-amber-300" : "text-slate-200";
  const canRun = !sim.emergency && !sim.finished;
  return (
    <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-r border-slate-800 bg-slate-950/95">
      <Section title="Pilotage de la simulation">
        <div className="grid grid-cols-2 gap-1.5">
          <Btn tone="ok" onClick={a.start} disabled={!canRun || (sim.started && !sim.paused)}>
            <Play className="h-3.5 w-3.5" /> DÉMARRER
          </Btn>
          <Btn tone="warn" onClick={a.pause} disabled={!sim.running || sim.paused || sim.emergency}>
            <Pause className="h-3.5 w-3.5" /> PAUSE
          </Btn>
          <Btn tone="primary" onClick={a.resume} disabled={!sim.running || !sim.paused || sim.emergency}>
            <Play className="h-3.5 w-3.5" /> REPRENDRE
          </Btn>
          <Btn onClick={a.stepNext} disabled={!canRun}>
            <SkipForward className="h-3.5 w-3.5" /> ÉTAPE SUIVANTE
          </Btn>
          <Btn onClick={a.reset}>
            <RotateCcw className="h-3.5 w-3.5" /> RÉINITIALISER
          </Btn>
          {sim.emergency ? (
            <Btn tone="warn" onClick={a.rearm}>
              <Power className="h-3.5 w-3.5" /> RÉARMER
            </Btn>
          ) : (
            <Btn tone="danger" onClick={a.emergencyStop} disabled={!sim.started || sim.finished}>
              <OctagonX className="h-3.5 w-3.5" /> ARRÊT D&apos;URGENCE
            </Btn>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
          <span>Vitesse</span>
          <div className="flex gap-1">
            {[1, 2, 4, 8].map((v) => (
              <Btn key={v} tone={a.ui.speed === v ? "primary" : "default"} onClick={() => a.setUI({ speed: v })} className="px-1.5 py-0.5">
                ×{v}
              </Btn>
            ))}
          </div>
        </div>
      </Section>

      <Section title="État du procédé" right={<Badge tone={status.tone}>{status.label}</Badge>}>
        <div className="mb-1 text-xs font-semibold text-sky-200">
          Étape {Math.min(7, st + 1)}/7 — {STAGES[Math.min(6, st)].name}
        </div>
        <div className="mb-1.5 h-1.5 overflow-hidden rounded bg-slate-800">
          <div className="h-full bg-sky-500 transition-[width]" style={{ width: `${Math.round(sim.proc.progress * 100)}%` }} />
        </div>
        <p className={`mb-1.5 text-xs leading-snug ${msgTone}`}>{sim.proc.message}</p>
        <KV k="Lot" v={`${b.id} (${sim.proc.batchIndex + 1}/${sim.batches.length})`} tone="info" />
        <KV k="Ferme" v={b.farm} />
        <KV k="Équipement" v={st === 4 ? b.targetTank ?? "—" : STAGE_MACHINE[st]} />
        <KV k="Volume" v={`${b.volumeInitial.toLocaleString("fr-FR")} L`} />
        <KV k="Température" v={fmt(temp, 1, "°C")} />
        <KV k="Débit" v={`${Math.round(flow).toLocaleString("fr-FR")} L/h`} />
      </Section>

      <Section title="Décision MilkScan AI & nettoyage">
        <div className="space-y-2.5">
          <MilkScanButtons />
          <CleaningButton />
        </div>
      </Section>

      <PendingActions />

      <Section title="Étapes du procédé">
        <ol className="relative space-y-1">
          {STAGES.map((stg, i) => {
            const s = b.stages[i];
            const tone = stageTone(s);
            const dot = tone === "ok" ? "bg-emerald-500" : tone === "info" ? "bg-sky-500 animate-pulse" : tone === "alarm" ? "bg-red-500" : tone === "warn" ? "bg-amber-500" : "bg-slate-600";
            const text = tone === "ok" ? "text-emerald-200" : tone === "info" ? "text-sky-200" : tone === "alarm" ? "text-red-200" : tone === "warn" ? "text-amber-200" : "text-slate-400";
            return (
              <li key={stg.id}>
                <button
                  type="button"
                  aria-label={`Étape ${i + 1} : ${stg.name}`}
                  onClick={() => a.focusPreset(stg.preset)}
                  className={`flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-slate-800 ${i === st ? "bg-slate-800/70" : ""}`}
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
                  <span className={`flex-1 ${text}`}>
                    {i + 1}. {stg.short}
                  </span>
                  <span className="text-[10px] uppercase text-slate-500">
                    {s === "done" ? "terminé" : s === "active" ? "en cours" : s === "blocked" ? "bloqué" : s === "warning" ? "attente" : ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </Section>

      <Section title="Vues caméra">
        <div className="grid grid-cols-2 gap-1">
          {CAMERA_PRESETS.map((p) => (
            <Btn key={p.key} tone={a.ui.focus.kind === "preset" && a.ui.focus.key === p.key ? "primary" : "default"} onClick={() => a.focusPreset(p.key)} className="justify-start">
              <Crosshair className="h-3 w-3" /> {p.label}
            </Btn>
          ))}
        </div>
        <Btn tone={a.ui.pheExploded ? "primary" : "default"} className="mt-1.5 w-full" onClick={() => a.setUI({ pheExploded: !a.ui.pheExploded })}>
          <Layers className="h-3.5 w-3.5" /> Circuits internes des échangeurs
        </Btn>
      </Section>
    </aside>
  );
}

function PendingActions() {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const b = sim.batches[sim.proc.batchIndex];
  const st = sim.proc.stage;
  const items: React.ReactNode[] = [];
  if (st === 5 && sim.proc.sub === "hold")
    items.push(
      <div key="l2" className="space-y-1.5">
        <p className="text-xs text-amber-200">Station 2 : {b.id} reste EN ATTENTE tant que le laboratoire n&apos;a pas statué.</p>
        <div className="flex flex-wrap gap-1.5">
          <Btn tone="ok" onClick={() => a.labDecision2(b.id, true)}>Labo : conforme</Btn>
          <Btn tone="danger" onClick={() => a.labDecision2(b.id, false)}>Labo : non conforme</Btn>
          <Btn onClick={a.leaveOnHold}>Laisser en attente</Btn>
        </div>
      </div>,
    );
  if (sim.fault === "active")
    items.push(
      <div key="f" className="space-y-1.5">
        <p className="text-xs text-red-200">Défaut d&apos;alimentation vapeur : l&apos;eau chaude chute, la température de chambrage ne peut être tenue.</p>
        <Btn tone="warn" onClick={a.clearFault}>Acquitter / réparer le défaut vapeur (E-310)</Btn>
      </div>,
    );
  if (st <= 4 && (b.filling === "en attente" || sim.proc.sub === "mix"))
    items.push(
      <div key="t" className="space-y-1">
        <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
          Cuve de destination ({b.id})
          <select
            aria-label="Cuve de destination"
            value={b.targetTank ?? ""}
            onChange={(e) => a.setTargetTank(b.id, e.target.value)}
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs"
          >
            {STORAGE_TANKS.map((t) => (
              <option key={t} value={t}>
                {t} {sim.tanks[t].batchId ? `(${sim.tanks[t].batchId})` : "(vide)"}
              </option>
            ))}
          </select>
        </label>
        {sim.proc.sub === "mix" && <p className="text-xs text-red-300">Mélange de lots interdit : choisissez une cuve vide ou vidangez-la.</p>}
      </div>,
    );
  if (sim.emergency) items.unshift(<p key="e" className="text-xs text-red-300">Arrêt d&apos;urgence : appuyez sur RÉARMER puis REPRENDRE.</p>);
  if (!items.length) return null;
  return (
    <Section title="Actions requises / paramètres du lot">
      <div className="space-y-2.5">{items}</div>
    </Section>
  );
}

/** Indicateur + interrupteur d'envoi des données vers le système (tableau de bord). */
function LinkBadge() {
  const link = useLink();
  const dot = link.status === "connecté" ? "bg-emerald-400" : link.status === "hors ligne" ? "bg-red-500" : link.status === "désactivé" ? "bg-slate-500" : "bg-amber-400";
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => link.setEnabled(!link.enabled)}
        title={link.error ? `Erreur : ${link.error} — vérifiez que l'API (backend/api) tourne sur le port 3001` : "Activer / désactiver l'envoi des données vers le système"}
        className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
      >
        <span className={`h-2 w-2 rounded-full ${dot}`} />
        Système : {link.status}
      </button>
      <IotBadge />
      <Link href="/dashboard" target="_blank" className="rounded border border-sky-600 bg-sky-900/50 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-800/60">
        Tableau de bord ↗
      </Link>
    </div>
  );
}

/** IoT command channel: shows whether the twin listens for production-start commands and the last one. */
function IotBadge() {
  const iot = useIotLink();
  const dot = iot.status === "connecté" ? "bg-emerald-400" : iot.status === "hors ligne" ? "bg-red-500" : "bg-amber-400";
  const last = iot.last;
  return (
    <span
      title={last ? `${last.startEventId} (échantillon ${last.sampleId}) : ${last.state}${last.detail ? ` — ${last.detail}` : ""}` : "Commandes de démarrage IoT (ESP32 → API → jumeau)"}
      className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      IoT : {last ? `${last.startEventId} ${last.state}` : iot.status}
    </span>
  );
}
