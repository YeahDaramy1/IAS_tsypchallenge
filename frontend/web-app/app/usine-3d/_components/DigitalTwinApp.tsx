"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLatestProbe } from "@/lib/probe";
import { startPublisher } from "../_lib/telemetry";
import { startSimCommandListener } from "../_lib/simCommands";
import { useSim } from "../_lib/store";
import { LabelLayer } from "./scene/core";
import Scene from "./scene/Scene";
import { BottomPanel } from "./ui/BottomPanel";
import { ControlPanel, EmergencyButton, NextAction, TopBar } from "./ui/Controls";
import { Inspector } from "./ui/Inspector";
import { OptionsDrawer } from "./ui/OptionsDrawer";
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

/** Applies the reception prototype's latest fresh measurement (ESP32 via the platform) to the lot waiting at reception. */
function ProbeFeed() {
  const { reading, fresh } = useLatestProbe(5000);
  const enabled = useSim((s) => s.ui.useProbe);
  const apply = useSim((s) => s.applyProbe);
  useEffect(() => {
    if (enabled && fresh && reading) apply(reading);
  }, [enabled, fresh, reading, apply]);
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
  const showBack = selected || focus.key !== "usine";
  const ctl = "flex min-h-11 items-center gap-2 rounded-md border-2 px-4 text-[16px] font-medium";
  return (
    <>
      {showBack && (
        <button type="button" onClick={() => focusPreset("usine")} className={`absolute left-4 top-4 border-[#1c1f23] bg-[#1c1f23] text-white hover:bg-[#33383f] ${ctl}`}>
          Revenir à la vue complète
        </button>
      )}
      <button
        type="button"
        onClick={onToggleFullscreen}
        title={fullscreen ? "Quitter le plein écran (Échap)" : "Afficher la 3D en plein écran"}
        className={`absolute right-4 top-4 border-[#9aa0a6] bg-white text-[#1c1f23] hover:bg-[#eceef0] ${ctl}`}
      >
        {fullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
        {fullscreen ? "Quitter le plein écran" : "Plein écran"}
      </button>
      {fullscreen && (
        <div className="absolute bottom-4 left-4 w-[22rem] space-y-3 rounded-md border-2 border-[#c9cdd2] bg-[#f2f3f4] p-4">
          <NextAction compact />
          <EmergencyButton />
        </div>
      )}
      <div className="pointer-events-none absolute bottom-3 right-4 bg-white/85 px-2.5 py-1 text-[13px] text-[#5d636b]">
        Données simulées · simulation pédagogique non certifiée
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
    <div ref={ref} className={expanded ? "fixed inset-0 z-40 bg-white" : "relative min-h-0 flex-1 bg-white"}>
      <Scene />
      <LabelLayer />
      <SceneOverlay fullscreen={fullscreen} onToggleFullscreen={toggle} />
    </div>
  );
}

export default function DigitalTwinApp() {
  return (
    <div className="fixed inset-0 flex flex-col bg-white font-sans text-ink">
      <SimulationDriver />
      <TelemetryPublisher />
      <IotCommandListener />
      <ProbeFeed />
      <Keyboard />
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <ControlPanel />
        <div className="flex min-w-0 flex-1 flex-col">
          <SceneArea />
          <BottomPanel />
        </div>
        <Inspector />
      </div>
      <RulesDialog />
      <OptionsDrawer />
    </div>
  );
}
