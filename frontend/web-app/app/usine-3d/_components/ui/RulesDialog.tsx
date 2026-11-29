"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { useSim } from "../../_lib/store";
import type { RangeRule, RulesConfig } from "../../_lib/types";
import { Btn } from "./common";

function Num({ label, value, onChange, step = 0.1 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
      {label}
      <input
        type="number"
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-20 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-right font-mono"
      />
    </label>
  );
}

function RangeEditor({ title, unit, r, onChange }: { title: string; unit: string; r: RangeRule; onChange: (r: RangeRule) => void }) {
  return (
    <fieldset className="rounded border border-slate-800 p-2">
      <legend className="px-1 text-[11px] font-semibold text-slate-400">
        {title} ({unit})
      </legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        <Num label="Habituel min" value={r.usual[0]} onChange={(v) => onChange({ ...r, usual: [v, r.usual[1]] })} />
        <Num label="Habituel max" value={r.usual[1]} onChange={(v) => onChange({ ...r, usual: [r.usual[0], v] })} />
        <Num label="Surveiller min" value={r.watch[0]} onChange={(v) => onChange({ ...r, watch: [v, r.watch[1]] })} />
        <Num label="Surveiller max" value={r.watch[1]} onChange={(v) => onChange({ ...r, watch: [r.watch[0], v] })} />
      </div>
    </fieldset>
  );
}

export function RulesDialog() {
  const open = useSim((s) => s.ui.rulesOpen);
  if (!open) return null;
  return <RulesForm />;
}

function RulesForm() {
  const rules = useSim((s) => s.sim.rules);
  const a = useSim();
  const [r, setR] = useState<RulesConfig>(structuredClone(rules));
  const close = () => a.setUI({ rulesOpen: false });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Règles et profil">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 p-4 shadow-2xl">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-100">Règle de démonstration & profil de pasteurisation</h2>
          <Btn tone="ghost" onClick={close}>
            <X className="h-4 w-4" />
          </Btn>
        </div>
        <p className="mb-3 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] leading-snug text-amber-200">
          Aucun modèle GOOD/BAD validé n&apos;existe pour les mesures du prototype : le classifieur entraîné sur données publiques s&apos;est révélé non applicable. Ces plages sont INDICATIVES et configurables, à usage de démonstration. Elles n&apos;établissent pas la sécurité microbiologique. Le profil de pasteurisation est illustratif.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <RangeEditor title="pH" unit="pH" r={r.ph} onChange={(ph) => setR({ ...r, ph })} />
          <RangeEditor title="Conductivité à 25 °C" unit="mS/cm" r={r.ec25} onChange={(ec25) => setR({ ...r, ec25 })} />
          <RangeEditor title="Température réception" unit="°C" r={r.tempReception} onChange={(tempReception) => setR({ ...r, tempReception })} />
          <RangeEditor title="Température post-procédé" unit="°C" r={r.tempPost} onChange={(tempPost) => setR({ ...r, tempPost })} />
        </div>
        <fieldset className="mt-2 rounded border border-slate-800 p-2">
          <legend className="px-1 text-[11px] font-semibold text-slate-400">Profil de pasteurisation (illustratif) & stockage</legend>
          <div className="mb-2 flex flex-wrap gap-1.5">
            <Btn onClick={() => setR({ ...r, pasteurProfile: "HTST (illustratif)", requiredTemp: 72, requiredHold: 15 })}>HTST 72 °C / 15 s</Btn>
            <Btn onClick={() => setR({ ...r, pasteurProfile: "Profil renforcé (illustratif)", requiredTemp: 75, requiredHold: 20 })}>Renforcé 75 °C / 20 s</Btn>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <Num label="T requise (°C)" value={r.requiredTemp} onChange={(v) => setR({ ...r, requiredTemp: v, pasteurProfile: "Profil personnalisé (illustratif)" })} />
            <Num label="Chambrage requis (s)" value={r.requiredHold} step={1} onChange={(v) => setR({ ...r, requiredHold: v, pasteurProfile: "Profil personnalisé (illustratif)" })} />
            <Num label="Consigne eau chaude (°C)" value={r.hwSetpoint} step={0.5} onChange={(v) => setR({ ...r, hwSetpoint: v })} />
            <Num label="T max stockage (°C)" value={r.maxStorageTemp} onChange={(v) => setR({ ...r, maxStorageTemp: v })} />
            <Num label="Coefficient α (CE)" value={r.alpha} step={0.001} onChange={(v) => setR({ ...r, alpha: v })} />
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Profil : {r.pasteurProfile} — chambreur 26 L : temps de chambrage = 26 L / débit.</p>
        </fieldset>
        <div className="mt-3 flex justify-end gap-2">
          <Btn
            onClick={() => {
              a.resetRules();
              close();
            }}
          >
            Valeurs par défaut
          </Btn>
          <Btn onClick={close}>Annuler</Btn>
          <Btn
            tone="primary"
            onClick={() => {
              a.setRules(r);
              close();
            }}
          >
            Appliquer
          </Btn>
        </div>
      </div>
    </div>
  );
}
