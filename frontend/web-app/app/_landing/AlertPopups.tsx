"use client";

import { useEffect, useState } from "react";

type Level = "alerte" | "attention" | "info";
type Alert = { level: Level; tag: string; text: string; value: string };

// Demonstration alerts (simulated data), cycled while the sphere page is shown.
const ALERTS: Alert[] = [
  { level: "alerte", tag: "AT-305", text: "pH hors plage, citerne C-12", value: "6,38" },
  { level: "attention", tag: "TT-302", text: "Chambreur proche du seuil", value: "72,1 °C" },
  { level: "alerte", tag: "FDV-301", text: "Dérivation : retour en tête", value: "DIVERT" },
  { level: "info", tag: "LOT-004", text: "Mis en attente, contrôle labo", value: "VERIF_LABO" },
  { level: "attention", tag: "EC25", text: "Conductivité en hausse", value: "5,7 mS/cm" },
  { level: "alerte", tag: "TK-502", text: "Stockage au-dessus de 6 °C", value: "6,4 °C" },
];

// Callout anchors around the sphere (percent of the sphere box), mirrored left/right and kept
// above/below the headline band (≈ 30–70 % of the box) so they never cover it.
// Order alternates sides so consecutive pop-ups never land next to each other.
const SLOTS = [
  { top: "2%", left: "-64%", side: "right" },
  { top: "84%", left: "108%", side: "left" },
  { top: "-8%", left: "106%", side: "left" },
  { top: "90%", left: "-60%", side: "right" },
] as const;

// Monochrome cards: only a true "alerte" gets the single red accent.
const LABEL: Record<Level, string> = { alerte: "Alerte", attention: "Attention", info: "Info" };
const MARK: Record<Level, string> = { alerte: "bg-[#ff4d5e]", attention: "bg-white/70", info: "bg-white/35" };

const EVERY = 1900; // ms between two pop-ups
const LIFE = 5600; // ms a pop-up stays on screen (matches the CSS animation)

export default function AlertPopups({ active }: { active: boolean }) {
  const [items, setItems] = useState<{ id: number; slot: number; alert: Alert }[]>([]);

  useEffect(() => {
    if (!active) {
      const id = setTimeout(() => setItems([]), 0);
      return () => clearTimeout(id);
    }
    let n = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const push = () => {
      const id = n++;
      setItems((cur) => [...cur.filter((i) => i.slot !== id % SLOTS.length), { id, slot: id % SLOTS.length, alert: ALERTS[id % ALERTS.length] }]);
      timers.push(setTimeout(() => setItems((cur) => cur.filter((i) => i.id !== id)), LIFE));
    };
    push();
    const iv = setInterval(push, EVERY);
    return () => {
      clearInterval(iv);
      timers.forEach(clearTimeout);
    };
  }, [active]);

  return (
    <>
      {/* Desktop: callouts floating around the sphere */}
      <div className="pointer-events-none absolute inset-0 hidden md:block" aria-live="polite">
        {items.map(({ id, slot, alert }) => {
          const s = SLOTS[slot];
          return (
            <div
              key={id}
              className="landing-popup absolute w-[min(16.5rem,25vw)]"
              data-side={s.side}
              style={{ top: s.top, left: s.left }}
            >
              <Card alert={alert} />
              {/* leader: hairline + square node towards the sphere */}
              <span
                aria-hidden
                className={`landing-popup-leader absolute top-1/2 h-px w-[min(4.5rem,6vw)] bg-white/25 ${s.side === "right" ? "left-full origin-left" : "right-full origin-right"}`}
              />
              <span
                aria-hidden
                className="landing-popup-node absolute top-1/2 size-[5px] -translate-y-1/2 border border-white/70 bg-black"
                style={s.side === "right" ? { left: "calc(100% + min(4.5rem, 6vw))" } : { right: "calc(100% + min(4.5rem, 6vw))" }}
              />
            </div>
          );
        })}
      </div>

      {/* Mobile: one card at a time under the nav */}
      <div className="pointer-events-none absolute inset-x-4 top-16 md:hidden" aria-live="polite">
        {items.slice(-1).map(({ id, alert }) => (
          <div key={id} className="landing-popup" data-side="right">
            <Card alert={alert} />
          </div>
        ))}
      </div>
    </>
  );
}

function Card({ alert }: { alert: Alert }) {
  return (
    <div className="relative border border-white/[0.09] bg-[#0b0b0d] shadow-[0_24px_48px_-24px_rgba(0,0,0,1)]">
      <div className="flex items-center gap-2 border-b border-white/[0.07] px-3.5 py-2 font-mono text-[9px] uppercase tracking-[0.18em]">
        <span className={`size-[5px] ${MARK[alert.level]}`} />
        <span className="text-white/80">{LABEL[alert.level]}</span>
        <span className="text-white/25">/</span>
        <span className="text-white/45">{alert.tag}</span>
        <span className="ml-auto text-white/25">Simulé</span>
      </div>
      <div className="px-3.5 pb-3 pt-2.5">
        <p className="text-[12.5px] leading-snug text-white/70">{alert.text}</p>
        <p className="mt-1 text-[22px] font-light leading-none tracking-[-0.02em] text-white tabular-nums">{alert.value}</p>
      </div>
      {/* time-to-dismiss hairline */}
      <div className="absolute inset-x-0 bottom-0 h-px bg-white/[0.06]">
        <div className="landing-popup-bar h-full bg-white/60" />
      </div>
    </div>
  );
}
