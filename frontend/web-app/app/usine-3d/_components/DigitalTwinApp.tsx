"use client";

import { useEffect } from "react";
import { useSim } from "../_lib/store";
import { LabelLayer } from "./scene/core";
import Scene from "./scene/Scene";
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

function SceneOverlay() {
  const selected = useSim((s) => s.ui.selectedId);
  const focus = useSim((s) => s.ui.focus);
  const focusPreset = useSim((s) => s.focusPreset);
  const showBack = selected || focus.key !== "usine";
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
      <div className="pointer-events-none absolute bottom-2 right-3 rounded bg-slate-950/70 px-2 py-1 text-[10px] text-amber-300">
        Données simulées · temps de transfert compressé · simulation pédagogique non certifiée
      </div>
    </>
  );
}

export default function DigitalTwinApp() {
  return (
    <div className="fixed inset-0 flex flex-col bg-slate-950 font-sans text-slate-100">
      <SimulationDriver />
      <Keyboard />
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <Scene />
            <LabelLayer />
            <SceneOverlay />
          </div>
          <BottomPanel />
        </div>
        <Inspector />
      </div>
      <RulesDialog />
    </div>
  );
}
