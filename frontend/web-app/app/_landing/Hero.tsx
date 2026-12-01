"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AlertPopups from "./AlertPopups";
import BgImage from "./BgImage";
import RingBurst from "./RingBurst";
import { INTRO, heroState, type HeroScene } from "./heroState";

const SphereScene = dynamic(() => import("./SphereScene"), { ssr: false });

export default function Hero() {
  const section = useRef<HTMLElement>(null);
  const [scene, setScene] = useState<HeroScene>("sphere");
  const [introKey, setIntroKey] = useState(0);
  const [burst, setBurst] = useState(0);
  const [alert, setAlert] = useState(false);
  const [ready, setReady] = useState(false);

  // Scroll → scene switch (one-shot transitions, like full-page slides).
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heroState.reduced = reduced;
    heroState.introAt = performance.now();
    heroState.scene = "sphere";
    heroState.ready = false;
    const onReady = () => setReady(true);
    window.addEventListener("landing:ready", onReady);
    document.documentElement.classList.add("landing-snap");

    let current: HeroScene = "sphere";
    const update = () => {
      const el = section.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      const next: HeroScene = -top > window.innerHeight * 0.18 ? "net" : "sphere";
      if (next === current) return;
      current = next;
      heroState.scene = next;
      heroState.sceneAt = performance.now();
      if (next === "sphere") {
        heroState.introAt = performance.now(); // replay the intro, as on the reference
        setIntroKey((k) => k + 1);
      } else {
        setBurst((b) => b + 1);
      }
      setScene(next);
    };
    const onMove = (e: PointerEvent) => {
      heroState.mx = (e.clientX / window.innerWidth) * 2 - 1;
      heroState.my = (e.clientY / window.innerHeight) * 2 - 1;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      document.documentElement.classList.remove("landing-snap");
      window.removeEventListener("landing:ready", onReady);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  // Intro timeline for the alert pop-ups (restarts with the intro).
  useEffect(() => {
    if (scene !== "sphere" || !ready) {
      const id = setTimeout(() => setAlert(false), 0);
      return () => clearTimeout(id);
    }
    const b = setTimeout(() => setAlert(true), INTRO.alert * 1000);
    return () => {
      clearTimeout(b);
      setAlert(false);
    };
  }, [scene, introKey, ready]);

  return (
    <section ref={section} className="relative h-[200vh]" aria-label="Présentation">
      {/* snap targets: one per hero "page" */}
      <div aria-hidden className="landing-snap-point absolute inset-x-0 top-0 h-screen" />
      <div aria-hidden className="landing-snap-point absolute inset-x-0 top-[100vh] h-screen" />

      <div className="landing-stage sticky top-0 h-screen overflow-hidden" data-scene={scene} data-ready={ready}>
        {/* Page 2 backdrop: the tanker at the reception bay, seen through the net */}
        {/* Page 1 backdrop: the dairy hall, sphere floating at its vanishing point */}
        <div className="landing-hall-photo absolute inset-0">
          <BgImage src="/landing/usine.jpg" fade="hero" opacity={0.85} position="center 45%" />
        </div>
        <div className="absolute inset-0">
          <SphereScene />
        </div>
        <div aria-hidden className="landing-horizon pointer-events-none absolute inset-x-0 bottom-0 h-[40vh]" />
        <RingBurst trigger={burst} />

        {/* Page 1 — the sphere */}
        <div key={`s${introKey}`} data-ready={ready} className="landing-page-sphere pointer-events-none absolute inset-0">
          <div className="absolute inset-0 flex items-center justify-center px-4 text-center">
            <h1 className="landing-title max-w-[17ch] text-[clamp(2.5rem,6.6vw,5.4rem)] font-normal leading-[0.98] tracking-[-0.045em]">
              Une ligne qui réagit avant que le lot ne parte.
            </h1>
          </div>
          <p className="landing-subtitle absolute inset-x-0 bottom-[10vh] mx-auto max-w-[30rem] px-6 text-center text-[clamp(0.9rem,1.25vw,1.05rem)] leading-relaxed text-white/85">
            Dépistage du lait cru à la réception, pasteurisation HTST surveillée, nettoyage NEP et traçabilité de chaque lot.
          </p>

          <div className="pointer-events-none absolute inset-0 md:left-1/2 md:top-[46%] md:h-[48vh] md:w-[48vh] md:-translate-x-1/2 md:-translate-y-1/2">
            <AlertPopups active={alert} />
          </div>
        </div>

        {/* Page 2 — inside the net */}
        <div className="landing-page-net pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
          <p className="text-[clamp(1.6rem,3.3vw,2.6rem)] leading-tight tracking-[-0.025em]">
            Écartez le lait qu&apos;il ne faut pas traiter.
          </p>
          <p className="mt-7 max-w-[24ch] text-[clamp(1.6rem,3.3vw,2.6rem)] leading-[1.15] tracking-[-0.025em] sm:max-w-[30ch]">
            MilkScan AI signale chaque citerne suspecte à la réception, avant qu&apos;elle rejoigne la ligne.
          </p>
          <Link
            href="/usine-3d"
            className="pointer-events-auto mt-8 inline-flex items-center gap-2 bg-[#2b3bff] px-3.5 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-white transition hover:bg-[#4453ff]"
          >
            Lancer la démo →
          </Link>
        </div>
      </div>
    </section>
  );
}
