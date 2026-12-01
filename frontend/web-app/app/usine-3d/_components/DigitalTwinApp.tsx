"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { STAGES } from "../_lib/scenarios";
import { startPublisher } from "../_lib/telemetry";
import { startSimCommandListener } from "../_lib/simCommands";
import { useSim } from "../_lib/store";
import { LabelLayer } from "./scene/core";
import Scene from "./scene/Scene";
import { CleaningButton, MilkScanButtons } from "./ui/ActionButtons";
import { BottomPanel } from "./ui/BottomPanel";
import { Sidebar, TopBar } from "./ui/Controls";
import { Inspector } from "./ui/Inspector";
import { RulesDialog } from "./ui/RulesDialog";

/** Horloge de simulation : 10 pas fixes de 0,1 s par seconde réelle (× vitesse). */
function SimulationDriver() {
  const advance = useSim((s) => s.advanceRealTime);
  useEffect(() => {
    // Accès de débogage (développement uniquement) pour les tests automatisés.
    if (process.env.NODE_ENV !== "production") (window as unknown as { __milkscan: typeof useSim }).__milkscan = useSim;
  }, []);
  useEffect(() => {
    const h = window.setInterval(advance, 100);
    return () => window.clearInterval(h);
  }, [advance]);
  return null;
}

/** Envoi des données du jumeau vers le système (API backend). */
function TelemetryPublisher() {
  useEffect(() => startPublisher(() => useSim.getState().sim), []);
  return null;
}

/** Listens for IoT production-start commands and acknowledges them (received / started / failed). */
function IotCommandListener() {
  useEffect(() => startSimCommandListener(), []);
  return null;
}

function Keyboard() {
  const focusPreset = useSim((s) => s.focusPreset);
  useEffect(() => {
    // Onglet chargé en arrière-plan : forcer la mesure du canvas 3D au retour au premier plan.
    const vis = () => document.visibilityState === "visible" && window.dispatchEvent(new Event("resize"));
    const t = window.setTimeout(() => window.dispatchEvent(new Event("resize")), 600);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") focusPreset("usine");
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [focusPreset]);
  return null;
}

function SceneOverlay({ fullscreen, onToggleFullscreen }: { fullscreen: boolean; onToggleFullscreen: () => void }) {
  const selected = useSim((s) => s.ui.selectedId);
  const focus = useSim((s) => s.ui.focus);
  const focusPreset = useSim((s) => s.focusPreset);
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const showBack = selected || focus.key !== "usine";
  const stage = STAGES[Math.min(6, sim.proc.stage)];
  return (
    <>
      {showBack && (
        <button
          type="button"
          onClick={() => focusPreset("usine")}
          className="absolute left-3 top-3 rounded border border-sky-500 bg-sky-600/90 px-3 py-1.5 text-xs font-bold tracking-wide text-white shadow hover:bg-sky-500"
        >
          RETOUR À LA VUE COMPLÈTE
        </button>
      )}
      <button
        type="button"
        onClick={onToggleFullscreen}
        title={fullscreen ? "Quitter le plein écran (Échap)" : "Afficher la 3D en plein écran"}
        className="absolute right-3 top-3 flex items-center gap-1.5 rounded border border-slate-500 bg-slate-900/85 px-3 py-1.5 text-xs font-bold text-slate-100 shadow hover:bg-slate-800"
      >
        {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        {fullscreen ? "Quitter le plein écran" : "Plein écran"}
      </button>
      <div className="absolute bottom-3 left-3 w-[22rem] space-y-2 rounded-lg border border-slate-700 bg-slate-950/85 p-2.5 shadow-xl backdrop-blur">
        <div className="text-[11px] text-slate-300">
          <span className="font-bold text-sky-300">{sim.cip.active ? "NEP" : `Étape ${Math.min(7, sim.proc.stage + 1)}/7`}</span> — {sim.cip.active ? "Nettoyage en place" : stage.name}
          <div className="truncate text-slate-400" title={sim.proc.message}>
            {sim.proc.message}
          </div>
        </div>
        <MilkScanButtons big={fullscreen} />
        <CleaningButton big={fullscreen} />
        {fullscreen && (
          <div className="flex gap-1.5">
            <button type="button" onClick={sim.paused ? a.resume : a.pause} className="flex-1 rounded border border-slate-600 bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-100 hover:bg-slate-700">
              {sim.paused ? "REPRENDRE" : "PAUSE"}
            </button>
            <button type="button" onClick={sim.emergency ? a.rearm : a.emergencyStop} className="flex-1 rounded border border-red-500 bg-red-700 px-2 py-1 text-xs font-semibold text-white hover:bg-red-600">
              {sim.emergency ? "RÉARMER" : "ARRÊT D'URGENCE"}
            </button>
          </div>
        )}
      </div>
      <div className="pointer-events-none absolute bottom-2 right-3 rounded bg-slate-950/70 px-2 py-1 text-[10px] text-amber-300">
        Données simulées · temps de transfert compressé · simulation pédagogique non certifiée
      </div>
    </>
  );
}

function SceneArea() {
  const ref = useRef<HTMLDivElement>(null);
  const [nativeFs, setNativeFs] = useState(false);
  // Repli si l'API Fullscreen est refusée (iframe, navigateur intégré) : la 3D occupe toute la fenêtre.
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const on = () => setNativeFs(!!ref.current && document.fullscreenElement === ref.current);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    document.addEventListener("fullscreenchange", on);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("fullscreenchange", on);
      window.removeEventListener("keydown", esc);
    };
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => window.dispatchEvent(new Event("resize")), 50);
    return () => window.clearTimeout(t);
  }, [expanded, nativeFs]);
  const fullscreen = nativeFs || expanded;
  const toggle = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    if (expanded) {
      setExpanded(false);
      return;
    }
    const el = ref.current;
    if (el && document.fullscreenEnabled && el.requestFullscreen) {
      el.requestFullscreen().catch(() => setExpanded(true));
      // Certains navigateurs intégrés ignorent la demande sans erreur : repli après 400 ms.
      window.setTimeout(() => {
        if (!document.fullscreenElement) setExpanded(true);
      }, 400);
    } else setExpanded(true);
  };
  return (
    <div ref={ref} className={expanded ? "fixed inset-0 z-40 bg-slate-950" : "relative min-h-0 flex-1 bg-slate-950"}>
      <Scene />
      <LabelLayer />
      <SceneOverlay fullscreen={fullscreen} onToggleFullscreen={toggle} />
    </div>
  );
}

export default function DigitalTwinApp() {
  return (
    <div className="fixed inset-0 flex flex-col bg-slate-950 font-sans text-slate-100">
      <SimulationDriver />
      <TelemetryPublisher />
      <IotCommandListener />
      <Keyboard />
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <SceneArea />
          <BottomPanel />
        </div>
        <Inspector />
      </div>
      <RulesDialog />
    </div>
  );
}
