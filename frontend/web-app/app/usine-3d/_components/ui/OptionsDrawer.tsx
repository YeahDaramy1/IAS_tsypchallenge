"use client";

import { ArrowRight, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { CAMERA_PRESETS, CATALOG } from "../../_lib/catalog";
import { useIotLink } from "../../_lib/simCommands";
import { useLink } from "../../_lib/telemetry";
import { SCENARIOS } from "../../_lib/scenarios";
import { useSim } from "../../_lib/store";
import { SimulatedNote } from "./common";

const KEY_EQUIPMENT = ["TRK-101", "TK-101", "E-301", "HT-301", "FDV-301", "TK-401", "T-501", "T-502", "T-503", "ST-601", "REL-701", "CIP-901"];
const LEGEND: [string, string][] = [
  ["#f7f5ee", "Lait cru"],
  ["#ff8a2a", "Lait chaud (chauffage, chambreur)"],
  ["#ffc266", "Lait pasteurisé côté régénération"],
  ["#9fdcff", "Lait pasteurisé refroidi"],
  ["#2f7bff", "Eau glacée"],
  ["#ff4d1a", "Eau chaude (fluide chauffant)"],
  ["#d9dee4", "Vapeur"],
  ["#ff2d2d", "Lait rejeté / dérivé"],
];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-[#c9cdd2] px-5 py-4">
      <h3 className="mb-3 text-[14px] font-semibold uppercase tracking-[0.06em] text-[#5d636b]">{title}</h3>
      {children}
    </section>
  );
}

const btn = "inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-[15px] font-medium transition-colors";
const on = "border-[#1c1f23] bg-[#1c1f23] text-white";
const off = "border-[#9aa0a6] bg-white text-[#1c1f23] hover:bg-[#eceef0]";

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-[16px]">
      {label}
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="h-6 w-6 accent-[#1e7b34]" />
    </label>
  );
}

/** Advanced tools, out of the operator's way: scenario, speed, display, cameras, connections, equipment and legend. */
export function OptionsDrawer() {
  const open = useSim((s) => s.ui.optionsOpen);
  const a = useSim();
  const sim = a.sim;
  const link = useLink();
  const iot = useIotLink();
  const panel = useRef<HTMLDivElement>(null);
  const close = () => a.setUI({ optionsOpen: false });

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && a.setUI({ optionsOpen: false });
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, a]);

  if (!open) return null;
  const go = (fn: () => void) => () => {
    fn();
    close();
  };
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label="Fermer les options" className="absolute inset-0 bg-ink/30" onClick={close} />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Options" className="relative flex h-full w-[26rem] max-w-full flex-col overflow-y-auto bg-white text-ink shadow-2xl outline-none">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#c9cdd2] bg-white px-5 py-4">
          <h2 className="text-[20px] font-bold">Options</h2>
          <button type="button" onClick={close} className={`${btn} ${off} gap-2`}>
            <X className="h-5 w-5" /> Fermer
          </button>
        </div>

        <Group title="Scénario">
          <select
            aria-label="Scénario"
            value={sim.scenarioId}
            onChange={(e) => a.setScenario(Number(e.target.value))}
            className="block min-h-12 w-full rounded-md border border-ink/25 bg-white px-3 text-[16px]"
          >
            {SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Group>

        <Group title="Vitesse de la simulation">
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 4, 8].map((v) => (
              <button key={v} type="button" onClick={() => a.setUI({ speed: v })} className={`${btn} ${a.ui.speed === v ? on : off}`}>
                ×{v}
              </button>
            ))}
          </div>
        </Group>

        <Group title="Commandes">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={go(a.stepNext)} disabled={sim.emergency || sim.finished} className={`${btn} ${off} disabled:opacity-40`}>
              Étape suivante
            </button>
            <button type="button" onClick={go(a.reset)} className={`${btn} ${off}`}>
              Réinitialiser
            </button>
          </div>
        </Group>

        <Group title="Affichage">
          <Toggle label="Noms des équipements" value={a.ui.showLabels} onChange={(v) => a.setUI({ showLabels: v })} />
          <Toggle label="Cuves transparentes" value={a.ui.xray} onChange={(v) => a.setUI({ xray: v })} />
          <Toggle label="Circuits internes des échangeurs" value={a.ui.pheExploded} onChange={(v) => a.setUI({ pheExploded: v })} />
          <Toggle label="Journal et courbes en bas" value={a.ui.bottomOpen} onChange={(v) => a.setUI({ bottomOpen: v })} />
          <Toggle label="Mesures du prototype ESP32 à la réception" value={a.ui.useProbe} onChange={(v) => a.setUI({ useProbe: v })} />
        </Group>

        <Group title="Aller à une zone">
          <div className="grid grid-cols-2 gap-2">
            {CAMERA_PRESETS.map((p) => (
              <button key={p.key} type="button" onClick={go(() => a.focusPreset(p.key))} className={`${btn} ${off} justify-start text-left`}>
                {p.label}
              </button>
            ))}
          </div>
        </Group>

        <Group title="Équipements">
          <div className="flex flex-col">
            {KEY_EQUIPMENT.filter((id) => CATALOG[id]).map((id) => (
              <button key={id} type="button" onClick={go(() => a.focusObject(id))} className="flex min-h-11 items-center justify-between gap-2 rounded-md px-2 text-left text-[15px] hover:bg-cream">
                <span>
                  <span className="font-mono font-semibold">{id}</span> {CATALOG[id].name}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-ink/50" />
              </button>
            ))}
          </div>
        </Group>

        <Group title="Couleurs des conduites">
          <ul className="space-y-1.5">
            {LEGEND.map(([c, l]) => (
              <li key={l} className="flex items-center gap-3 text-[15px]">
                <span className="h-4 w-4 shrink-0 rounded-full border border-ink/15" style={{ background: c }} />
                {l}
              </li>
            ))}
          </ul>
        </Group>

        <Group title="Connexions">
          <div className="space-y-2 text-[15px]">
            <label className="flex min-h-11 items-center justify-between gap-3">
              <span>
                Envoi au tableau de bord : <strong>{link.status}</strong>
              </span>
              <input type="checkbox" checked={link.enabled} onChange={(e) => link.setEnabled(e.target.checked)} className="h-6 w-6 accent-[#1e7b34]" />
            </label>
            {link.error ? <p className="text-[14px] text-[#b42318]">{link.error} : vérifiez que l&apos;API tourne (port 3001).</p> : null}
            <p>
              Commandes IoT : <strong>{iot.last ? `${iot.last.startEventId} ${iot.last.state}` : iot.status}</strong>
            </p>
            <button type="button" onClick={go(() => a.setUI({ rulesOpen: true }))} className={`${btn} ${off} w-full`}>
              Règles de dépistage et profil de pasteurisation
            </button>
          </div>
        </Group>

        <div className="px-5 py-4">
          <SimulatedNote className="!text-[13px]" />
          <p className="mt-2 text-[14px] text-[#5d636b]">Souris : clic gauche pour tourner, clic droit pour déplacer, molette pour zoomer.</p>
        </div>
      </div>
    </div>
  );
}
