"use client";

import { ArrowRight, Crosshair, X } from "lucide-react";
import { useState } from "react";
import { CATALOG } from "../../_lib/catalog";
import { STORAGE_TANKS, releaseChecks } from "../../_lib/engine";
import { DECISION_LABEL, NOMINAL_FEED_FLOW, holdingTimeFor } from "../../_lib/rules";
import { STAGES, clock } from "../../_lib/scenarios";
import { useSim } from "../../_lib/store";
import type { Sensor, SimState } from "../../_lib/types";
import { CleaningButton, MilkScanButtons } from "./ActionButtons";
import { Badge, Btn, KV, Section, SimulatedNote, fmt, releaseLabel, releaseTone } from "./common";

export function Inspector() {
  const selectedId = useSim((s) => s.ui.selectedId);
  const a = useSim();
  const sim = a.sim;
  if (!selectedId || !CATALOG[selectedId]) return <Overview sim={sim} />;
  const info = CATALOG[selectedId];
  const link = (id: string) => {
    const clean = id.split(" ")[0];
    return CATALOG[clean] ? (
      <button key={id} type="button" onClick={() => a.focusObject(clean)} className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-sky-200 hover:bg-slate-700">
        {id}
      </button>
    ) : (
      <span key={id} className="rounded border border-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
        {id}
      </span>
    );
  };
  return (
    <aside className="flex w-[22rem] shrink-0 flex-col overflow-y-auto border-l border-slate-800 bg-slate-950/95">
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 px-3 py-2.5">
        <div>
          <div className="font-mono text-xs text-sky-300">{info.id}</div>
          <h2 className="text-sm font-bold leading-tight text-slate-50">{info.name}</h2>
          <div className="mt-1 flex flex-wrap gap-1">
            <Badge tone="info">{info.category}</Badge>
            <Badge>Étape {info.stage + 1} · {STAGES[info.stage].short}</Badge>
          </div>
        </div>
        <Btn tone="ghost" onClick={() => a.select(null)} title="Fermer">
          <X className="h-4 w-4" />
        </Btn>
      </div>
      <div className="border-b border-slate-800 px-3 py-2">
        <Btn tone="primary" className="w-full" onClick={() => a.focusPreset("usine")}>
          RETOUR À LA VUE COMPLÈTE
        </Btn>
        <Btn className="mt-1 w-full" onClick={() => a.focusObject(info.id)}>
          <Crosshair className="h-3.5 w-3.5" /> Recentrer la caméra
        </Btn>
      </div>
      <Section title="Description">
        <p className="text-xs leading-relaxed text-slate-300">{info.description}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
          <span className="font-semibold text-slate-400">Rôle : </span>
          {info.role}
        </p>
      </Section>
      <Section title="Connexions">
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <span className="w-12 text-slate-500">Entrées</span>
          {info.inputs.map(link)}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
          <span className="w-12 text-slate-500">Sorties</span>
          {info.outputs.map(link)}
        </div>
      </Section>
      {info.valve && <ValvePanel id={info.valve} />}
      {info.id === "FDV-301" && <DiversionPanel />}
      {info.pump && <PumpPanel id={info.pump} />}
      {info.tank && <TankPanel id={info.tank} />}
      {info.station && <StationPanel n={info.station} />}
      {["E-301", "E-310", "TK-310", "HT-301", "CP-301", "TCV-310"].includes(info.id) && <PasteurPanel />}
      {info.id === "TRK-101" && <TruckPanel />}
      {(info.id === "CIP-901" || info.id === "P-901" || info.id.startsWith("TK-90") || info.id.startsWith("L-90")) && (
        <Section title="Nettoyage en place (NEP)">
          <CleaningButton big />
        </Section>
      )}
      {(info.id === "REL-701" || info.id === "GATE-701") && <ReleasePanel />}
      {info.sensors && info.sensors.length > 0 && <SensorsPanel ids={info.sensors} />}
      {info.valves && info.valves.length > 0 && !info.valve && (
        <Section title="Vannes associées (surlignées en 3D)">
          <div className="space-y-0.5">
            {info.valves.map((v) => (
              <ValveRow key={v} id={v} />
            ))}
          </div>
        </Section>
      )}
      <div className="px-3 py-2">
        <SimulatedNote />
      </div>
    </aside>
  );
}

function ValveRow({ id }: { id: string }) {
  const v = useSim((s) => s.sim.valves[id]);
  const a = useSim();
  return (
    <div className="flex items-center justify-between gap-1 text-xs">
      <button type="button" className="font-mono text-amber-200 hover:underline" onClick={() => a.focusObject(id)}>
        {id}
      </button>
      <span className="flex-1 truncate px-1 text-slate-400">{v.name}</span>
      <Badge tone={v.open ? "ok" : "default"}>{v.kind === "diversion" ? (v.open ? "avant" : "dérivation") : v.open ? "ouverte" : "fermée"}</Badge>
      <Btn className="px-1 py-0" onClick={() => a.setValve(id, !v.open)}>
        {v.open ? "Fermer" : "Ouvrir"}
      </Btn>
    </div>
  );
}

function ValvePanel({ id }: { id: string }) {
  const v = useSim((s) => s.sim.valves[id]);
  const a = useSim();
  const diversion = v.kind === "diversion";
  const state = diversion ? (v.moving > 0 ? "EN TRANSITION" : v.open ? "AVANT (ouverte vers refroidissement)" : "DÉRIVATION (retour bac de lancement)") : v.open ? "OUVERTE" : "FERMÉE";
  return (
    <Section title="État et commande manuelle (simulée)">
      <KV k="Position" v={state} tone={v.open ? "ok" : diversion ? "alarm" : undefined} />
      <KV k="Mode" v={v.mode === "auto" ? "AUTOMATIQUE" : "MANUEL"} tone={v.mode === "manual" ? "warn" : undefined} />
      {v.kind === "control" && <KV k="Ouverture" v={`${Math.round(v.opening)} %`} />}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Btn tone="ok" onClick={() => a.setValve(id, true)} disabled={v.open && v.mode === "manual"}>
          {diversion ? "Passage AVANT" : "Ouvrir"}
        </Btn>
        <Btn tone={diversion ? "danger" : "default"} onClick={() => a.setValve(id, false)} disabled={!v.open && v.mode === "manual"}>
          {diversion ? "Forcer DÉRIVATION" : "Fermer"}
        </Btn>
        <Btn onClick={() => a.setValveAuto(id)} disabled={v.mode === "auto"}>
          Mode auto
        </Btn>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
        La position des vannes conditionne les routes de produit : fermer une vanne sur la route active arrête le transfert.
      </p>
    </Section>
  );
}

function DiversionPanel() {
  const sim = useSim((s) => s.sim);
  const ph = sim.phys;
  const R = sim.rules;
  const v = sim.valves["FDV-301"];
  const b = sim.batches[sim.proc.batchIndex];
  const okT = ph.holdEndTemp >= R.requiredTemp;
  const okH = ph.holdingTime >= R.requiredHold;
  const forward = v.open && v.moving <= 0;
  return (
    <>
      <Section title="Principe de fonctionnement">
        <svg viewBox="0 0 300 120" className="mb-2 w-full rounded bg-slate-900">
          <defs>
            <marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 z" fill="#94a3b8" />
            </marker>
          </defs>
          <line x1="10" y1="45" x2="128" y2="45" stroke={ph.feedFlow > 0 ? "#ff8a2a" : "#475569"} strokeWidth="6" />
          <line x1="172" y1="45" x2="290" y2="45" stroke={forward && ph.feedFlow > 0 ? "#22c55e" : "#334155"} strokeWidth="6" />
          <line x1="150" y1="67" x2="150" y2="112" stroke={!forward && ph.feedFlow > 0 ? "#ef4444" : "#334155"} strokeWidth="6" />
          <circle cx="150" cy="45" r="22" fill="#1e293b" stroke={v.moving > 0 ? "#f59e0b" : forward ? "#22c55e" : "#ef4444"} strokeWidth="3" />
          <text x="150" y="49" textAnchor="middle" fontSize="10" fill="#e2e8f0" fontWeight="700">
            FDV
          </text>
          <text x="12" y="34" fontSize="10" fill="#cbd5e1">Entrée (chambreur)</text>
          <text x="186" y="34" fontSize="10" fill="#cbd5e1">AVANT → refroid.</text>
          <text x="158" y="104" fontSize="10" fill="#cbd5e1">DÉRIVATION → bac</text>
        </svg>
        <p className="text-xs leading-relaxed text-slate-300">
          La sonde TT-303 en sortie de chambreur et le temps de chambrage calculé (volume chambreur / débit) sont comparés au profil requis. Si l&apos;une des conditions n&apos;est pas remplie, l&apos;actionneur (rappel par ressort, sécurité « manque d&apos;air ») place la vanne en DÉRIVATION : le lait retourne au bac de lancement pour être retraité et ne peut pas aller vers le refroidissement. Le retour en position AVANT nécessite 2 s de conditions conformes. Le passage AVANT manuel est verrouillé (interlock) si non conforme.
        </p>
      </Section>
      <Section title="Conditions de pasteurisation (temps réel)">
        <KV k="Profil" v={`${R.pasteurProfile} : ${R.requiredTemp} °C / ${R.requiredHold} s`} />
        <KV k="T sortie chambreur (TT-303)" v={fmt(ph.holdEndTemp, 1, "°C")} tone={okT ? "ok" : "alarm"} />
        <KV k="Temps de chambrage" v={fmt(ph.holdingTime, 1, "s")} tone={okH ? "ok" : "alarm"} />
        <KV k="Débit (FT-301)" v={`${Math.round(ph.feedFlow)} L/h`} />
        <KV k="Conformité" v={ph.compliant ? "CONFORME" : "NON CONFORME"} tone={ph.compliant ? "ok" : "alarm"} />
        <KV k="Statut de dérivation" v={v.moving > 0 ? "transition" : forward ? "passage avant" : "dérivation active"} tone={forward ? "ok" : "alarm"} />
        <KV k={`Dérivations (${b.id})`} v={b.pasteurization.diversions} tone={b.pasteurization.diversions ? "warn" : undefined} />
      </Section>
    </>
  );
}

function PumpPanel({ id }: { id: string }) {
  const p = useSim((s) => s.sim.pumps[id]);
  const reqHold = useSim((s) => s.sim.rules.requiredHold);
  const a = useSim();
  const flow = (NOMINAL_FEED_FLOW * p.speed) / 100;
  return (
    <Section title="Pompe — état et commande (simulée)">
      <KV k="État" v={p.running ? "EN MARCHE" : "ARRÊT"} tone={p.running ? "ok" : undefined} />
      <KV k="Mode" v={p.mode === "auto" ? "AUTOMATIQUE" : "MANUEL"} tone={p.mode === "manual" ? "warn" : undefined} />
      <label className="mt-1 block text-xs text-slate-400">
        Vitesse : <span className="font-mono text-slate-100">{p.speed} %</span>
        <input type="range" min={60} max={130} step={5} value={p.speed} onChange={(e) => a.setPumpSpeed(id, Number(e.target.value))} className="mt-1 w-full accent-sky-500" />
      </label>
      {id === "P-301" && (
        <p className={`text-[11px] ${holdingTimeFor(flow) >= reqHold ? "text-emerald-300" : "text-red-300"}`}>
          Débit prévu {Math.round(flow)} L/h ⇒ temps de chambrage {holdingTimeFor(flow).toFixed(1)} s (requis {reqHold} s)
        </p>
      )}
      <div className="mt-2 flex gap-1.5">
        <Btn tone="ok" onClick={() => a.setPump(id, true)}>
          Démarrer
        </Btn>
        <Btn tone="danger" onClick={() => a.setPump(id, false)}>
          Arrêter
        </Btn>
        <Btn onClick={() => a.setPumpAuto(id)} disabled={p.mode === "auto"}>
          Mode auto
        </Btn>
      </div>
    </Section>
  );
}

function TankPanel({ id }: { id: string }) {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const t = sim.tanks[id];
  const b = sim.batches.find((x) => x.id === t.batchId);
  const cur = sim.batches[sim.proc.batchIndex];
  return (
    <Section title="Cuve — lot, niveau, température">
      <KV k="Lot contenu" v={t.batchId ?? "aucun (vide)"} tone={t.batchId ? "info" : undefined} />
      <KV k="Volume" v={`${Math.round(t.volume).toLocaleString("fr-FR")} / ${t.capacity.toLocaleString("fr-FR")} L`} />
      <KV k="Niveau" v={`${((t.volume / t.capacity) * 100).toFixed(1)} %`} />
      <KV k="Température" v={fmt(t.temp, 1, "°C")} />
      <KV k="Dernière mise à jour" v={t.lastUpdate !== null ? clock(t.lastUpdate) : "—"} />
      <KV k="Vanne d'entrée" v={t.inletValve ? `${t.inletValve} · ${sim.valves[t.inletValve].open ? "ouverte" : "fermée"}` : "—"} />
      <KV k="Vanne de sortie" v={t.outletValve ? `${t.outletValve} · ${sim.valves[t.outletValve].open ? "ouverte" : "fermée"}` : "—"} />
      {b && (
        <div className="mt-2 rounded border border-slate-800 bg-slate-900/60 p-2">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Dossier du lot {b.id}</div>
          <KV k="Ferme" v={b.farm} />
          <KV k="Volume initial" v={`${b.volumeInitial} L`} />
          <KV k="Remplissage" v={b.filling} />
          <KV k="Décision MilkScan AI" v={b.milkscan ? b.milkscan.decision : "—"} />
          <KV k="Pasteurisation" v={b.pasteurization.status} tone={b.pasteurization.status === "conforme" ? "ok" : undefined} />
          <KV k="Vérification station 2" v={b.screening2 ? DECISION_LABEL[b.screening2.decision] + (b.lab2 ? ` → labo : ${b.lab2}` : "") : "—"} />
          <KV k="Statut" v={releaseLabel(b.release)} tone={releaseTone(b.release)} />
          {b.screening2?.decision === "VERIF_LABO" && !b.lab2 && (b.release === "EN_ATTENTE" || sim.proc.sub === "hold") && (
            <div className="mt-1.5 flex gap-1.5">
              <Btn tone="ok" onClick={() => a.labDecision2(b.id, true)}>Labo : conforme</Btn>
              <Btn tone="danger" onClick={() => a.labDecision2(b.id, false)}>Labo : non conforme</Btn>
            </div>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {t.kind === "storage" && (STORAGE_TANKS as readonly string[]).includes(id) && cur.filling === "en attente" && (
          <Btn tone="primary" onClick={() => a.setTargetTank(cur.id, id)}>
            Destination de {cur.id}
          </Btn>
        )}
        {(t.kind === "storage" || t.kind === "quarantine") && t.batchId && (
          <Btn onClick={() => a.drainTank(id)} disabled={b?.release === "EN_ATTENTE"}>
            Vidanger + NEP (simulé)
          </Btn>
        )}
      </div>
    </Section>
  );
}

function StationPanel({ n }: { n: 1 | 2 }) {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const b = sim.batches[sim.proc.batchIndex];
  const r = b.screening2;
  const R = sim.rules;
  const hold = sim.proc.stage === (n === 1 ? 1 : 5) && sim.proc.sub === "hold";
  const tone = (l: string) => (l === "habituel" ? "ok" : l === "à surveiller" ? "warn" : "alarm");
  return (
    <Section title={n === 1 ? "Dépistage lait cru (avant procédé)" : "Vérification post-procédé"}>
      <p className="mb-1.5 text-[11px] leading-snug text-slate-400">
        {n === 1
          ? "Distinct de la vérification de pasteurisation (FDV-301 / chambreur) et de la vérification post-procédé (station 2)."
          : "Distinct du dépistage lait cru (station 1) et de la vérification de pasteurisation (FDV-301). Ne remplace PAS l'analyse microbiologique de laboratoire."}
      </p>
      {r ? (
        <>
          <KV k="Décision" v={DECISION_LABEL[r.decision]} tone={r.decision === "CONFORME" ? "ok" : r.decision === "NON_CONFORME" ? "alarm" : "warn"} />
          <KV k="pH" v={`${r.ph.toFixed(2)} · ${r.levels.ph}`} tone={tone(r.levels.ph)} />
          <KV k="CE brute" v={`${r.ec.toFixed(2)} mS/cm`} />
          <KV k="CE 25 °C" v={`${r.ec25.toFixed(2)} mS/cm · ${r.levels.ec25}`} tone={tone(r.levels.ec25)} />
          <KV k="Température" v={`${r.temp.toFixed(1)} °C · ${r.levels.temp}`} tone={tone(r.levels.temp)} />
          <KV k="Turbidité (indicatif)" v={`${r.turbV.toFixed(2)} V`} />
          <KV k="Heure" v={clock(r.time)} />
          {n === 2 && b.lab2 && <KV k="Laboratoire" v={b.lab2} />}
        </>
      ) : (
        <p className="text-xs text-slate-400">Aucune mesure pour {b.id}.</p>
      )}
      {hold && (
        <div className="mt-2 flex flex-wrap gap-1.5">
            <>
              <Btn tone="ok" onClick={() => a.labDecision2(b.id, true)}>Labo : conforme</Btn>
              <Btn tone="danger" onClick={() => a.labDecision2(b.id, false)}>Labo : non conforme</Btn>
              <Btn onClick={a.leaveOnHold}>Laisser en attente</Btn>
            </>
        </div>
      )}
      <div className="mt-2 rounded border border-slate-800 bg-slate-900/60 p-2 text-[11px] text-slate-300">
        <div className="mb-0.5 font-semibold text-slate-400">Règle de démonstration (configurable, non validée)</div>
        <div>pH habituel {R.ph.usual.join("–")} · à surveiller {R.ph.watch.join("–")}</div>
        <div>CE25 habituel {R.ec25.usual.join("–")} · à surveiller {R.ec25.watch.join("–")} mS/cm</div>
        <div>EC25 = EC / (1 + {R.alpha}·(T − 25))</div>
        <div>
          T {n === 1 ? "réception" : "post-procédé"} habituelle ≤ {(n === 1 ? R.tempReception : R.tempPost).usual[1]} °C
        </div>
      </div>
    </Section>
  );
}

function PasteurPanel() {
  const sim = useSim((s) => s.sim);
  const a = useSim();
  const ph = sim.phys;
  const b = sim.batches[sim.proc.batchIndex];
  const rec = b.pasteurization;
  return (
    <Section title="Pasteurisation — suivi">
      <KV k="Profil (illustratif)" v={`${sim.rules.pasteurProfile} ${sim.rules.requiredTemp} °C / ${sim.rules.requiredHold} s`} />
      <KV k="T réelle sortie chambreur" v={fmt(ph.holdEndTemp, 1, "°C")} tone={ph.holdEndTemp >= sim.rules.requiredTemp ? "ok" : "alarm"} />
      <KV k="T requise" v={`${sim.rules.requiredTemp} °C`} />
      <KV k="Temps de chambrage" v={`${fmt(ph.holdingTime, 1, "s")} (requis ${sim.rules.requiredHold} s)`} tone={ph.holdingTime >= sim.rules.requiredHold ? "ok" : "alarm"} />
      <KV k="Débit" v={`${Math.round(ph.feedFlow)} L/h`} />
      <div className="my-1 rounded border border-slate-800 bg-slate-900/60 p-1.5">
        <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Profil de température du lait</div>
        <KV k="Entrée lait cru" v={fmt(b.raw.temp, 1, "°C")} />
        <KV k="→ Régénération (TT-306)" v={fmt(ph.regenOut, 1, "°C")} />
        <KV k="→ Chauffage / chambreur (TT-303)" v={fmt(ph.holdEndTemp, 1, "°C")} />
        <KV k="→ Après régénération (TT-304)" v={fmt(ph.pastRegenOut, 1, "°C")} />
        <KV k="→ Sortie eau glacée (TT-305)" v={fmt(ph.coolSectionOut, 1, "°C")} />
        <KV k="→ Tank tampon (TT-401)" v={fmt(ph.coolerOut, 1, "°C")} />
        <KV k="Récupération de chaleur" v={ph.holdEndTemp > b.raw.temp + 5 ? `${Math.round(((ph.regenOut - b.raw.temp) / (ph.holdEndTemp - b.raw.temp)) * 100)} %` : "—"} />
      </div>
      <KV k="Eau chaude (TT-310)" v={fmt(ph.hwTemp, 1, "°C")} tone={sim.fault === "active" ? "alarm" : undefined} />
      <KV k="Ouverture vanne vapeur TCV-310" v={`${Math.round(sim.valves["TCV-310"].opening)} %`} />
      <KV k="Ouverture FCV-301 (débit)" v={`${Math.round(sim.valves["FCV-301"].opening)} %`} />
      <KV k="Conformité" v={ph.compliant ? "CONFORME" : "NON CONFORME"} tone={ph.compliant ? "ok" : "alarm"} />
      <KV k="Volume pasteurisé" v={`${Math.round(rec.forwardVolume)} / ${b.volumeInitial} L`} />
      <KV k="Dérivations" v={rec.diversions} />
      <label className="mt-1.5 block text-xs text-slate-400">
        Consigne eau chaude : <span className="font-mono text-slate-100">{sim.rules.hwSetpoint} °C</span>
        <input type="range" min={70} max={90} step={0.5} value={sim.rules.hwSetpoint} onChange={(e) => a.setRules({ hwSetpoint: Number(e.target.value) })} className="mt-1 w-full accent-orange-500" />
      </label>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <Btn tone={a.ui.pheExploded ? "primary" : "default"} onClick={() => a.setUI({ pheExploded: !a.ui.pheExploded })}>
          Circuits internes
        </Btn>
        {sim.fault === "active" && (
          <Btn tone="warn" onClick={a.clearFault}>
            Acquitter défaut vapeur
          </Btn>
        )}
      </div>
    </Section>
  );
}

function TruckPanel() {
  const sim = useSim((s) => s.sim);
  const b = sim.batches[sim.proc.batchIndex];
  return (
    <Section title="Lot livré">
      <KV k="Identifiant de lot" v={b.id} tone="info" />
      <KV k="Ferme" v={b.farm} />
      <KV k="Fournisseur" v={b.supplier} />
      <KV k="Heure d'arrivée" v={b.arrivalTime !== null ? clock(b.arrivalTime) : "en route"} />
      <KV k="Volume déclaré" v={`${b.volumeInitial.toLocaleString("fr-FR")} L`} />
      <KV k="Température citerne" v={fmt(b.raw.temp, 1, "°C")} />
      <KV k="Décision MilkScan AI" v={b.milkscan ? `${b.milkscan.decision} (${clock(b.milkscan.time)})` : "en attente"} tone={b.milkscan ? (b.milkscan.decision === "ACCEPTÉ" ? "ok" : "alarm") : "warn"} />
      <div className="mt-2">
        <MilkScanButtons />
      </div>
    </Section>
  );
}

function ReleasePanel() {
  const sim = useSim((s) => s.sim);
  const b = sim.batches[sim.proc.batchIndex];
  const checks = releaseChecks(sim, b);
  return (
    <Section title={`Exigences de libération — ${b.id}`}>
      {checks.map((c) => (
        <div key={c.label} className={`flex items-center gap-1.5 text-xs ${c.ok ? "text-emerald-300" : "text-red-300"}`}>
          <span>{c.ok ? "✔" : "✖"}</span>
          {c.label}
        </div>
      ))}
      <div className="mt-1.5">
        <KV k="Statut" v={releaseLabel(b.release)} tone={releaseTone(b.release)} />
        <KV k="Heure de libération" v={b.releaseTime !== null ? clock(b.releaseTime) : "—"} />
      </div>
    </Section>
  );
}

function SensorsPanel({ ids }: { ids: string[] }) {
  return (
    <Section title="Capteurs (valeurs simulées)">
      <div className="space-y-1">
        {ids.map((id) => (
          <SensorRow key={id} id={id} />
        ))}
      </div>
    </Section>
  );
}

function SensorRow({ id }: { id: string }) {
  const s = useSim((st) => st.sim.sensors[id]) as Sensor | undefined;
  const a = useSim();
  const [edit, setEdit] = useState(false);
  const [lo, setLo] = useState("");
  const [hi, setHi] = useState("");
  if (!s) return null;
  const d = s.unit === "L/h" ? 0 : s.unit === "pH" || s.unit === "mS/cm" || s.unit === "V" ? 2 : 1;
  return (
    <div className="rounded border border-slate-800 bg-slate-900/50 px-2 py-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-mono text-sky-200">{id}</span>
        <span className={`font-mono ${s.inAlarm ? "text-red-300" : "text-slate-100"}`}>
          {s.value.toFixed(d)} {s.unit}
        </span>
      </div>
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span className="truncate">{s.label}</span>
        <button
          type="button"
          className="text-sky-300 hover:underline"
          onClick={() => {
            setLo(s.alarmLow?.toString() ?? "");
            setHi(s.alarmHigh?.toString() ?? "");
            setEdit(!edit);
          }}
        >
          Seuils {s.alarmLow ?? "—"} / {s.alarmHigh ?? "—"}
        </button>
      </div>
      {s.inAlarm && <div className="text-[11px] font-semibold text-red-300">ALARME seuil</div>}
      {edit && (
        <div className="mt-1 flex items-center gap-1 text-[11px]">
          <input aria-label={`Seuil bas ${id}`} value={lo} onChange={(e) => setLo(e.target.value)} placeholder="bas" className="w-16 rounded border border-slate-700 bg-slate-950 px-1 py-0.5" />
          <input aria-label={`Seuil haut ${id}`} value={hi} onChange={(e) => setHi(e.target.value)} placeholder="haut" className="w-16 rounded border border-slate-700 bg-slate-950 px-1 py-0.5" />
          <Btn
            className="px-1.5 py-0.5"
            onClick={() => {
              const p = (x: string) => (x.trim() === "" || Number.isNaN(Number(x.replace(",", "."))) ? null : Number(x.replace(",", ".")));
              a.setSensorAlarm(id, p(lo), p(hi));
              setEdit(false);
            }}
          >
            Appliquer
          </Btn>
        </div>
      )}
    </div>
  );
}

function Overview({ sim }: { sim: SimState }) {
  const a = useSim();
  return (
    <aside className="flex w-[22rem] shrink-0 flex-col overflow-y-auto border-l border-slate-800 bg-slate-950/95">
      <Section title="Inspection">
        <p className="text-xs leading-relaxed text-slate-300">
          Cliquez sur un équipement de la scène 3D (vanne, pompe, cuve, capteur, échangeur, station…) pour afficher sa fiche, son état, ses connexions et ses commandes simulées.
        </p>
        <p className="mt-1 text-[11px] text-slate-500">Souris : clic gauche = rotation, clic droit = déplacement, molette = zoom. Échap = vue complète.</p>
      </Section>
      <Section title="Équipements clés">
        <div className="flex flex-col gap-1">
          {["TRK-101", "TK-101", "CIP-901", "E-301", "HT-301", "FDV-301", "CP-301", "TK-401", "T-501", "T-502", "T-503", "ST-601", "REL-701"].map((id) => (
            <button key={id} type="button" onClick={() => a.focusObject(id)} className="flex items-center justify-between rounded px-1.5 py-1 text-left text-xs hover:bg-slate-800">
              <span>
                <span className="font-mono text-sky-300">{id}</span> <span className="text-slate-300">{CATALOG[id].name}</span>
              </span>
              <ArrowRight className="h-3 w-3 text-slate-500" />
            </button>
          ))}
        </div>
      </Section>
      <Section title="Légende des flux">
        {[
          ["#f7f5ee", "Lait cru"],
          ["#ff8a2a", "Lait chaud (chauffage, chambreur)"],
          ["#ffc266", "Lait pasteurisé côté régénération"],
          ["#9fdcff", "Lait pasteurisé refroidi"],
          ["#2f7bff", "Eau glacée"],
          ["#ff4d1a", "Eau chaude (fluide chauffant)"],
          ["#d9dee4", "Vapeur"],
          ["#ff2d2d", "Lait rejeté / dérivé"],
        ].map(([c, l]) => (
          <div key={l} className="flex items-center gap-2 text-xs text-slate-300">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />
            {l}
          </div>
        ))}
        <div className="mt-1 flex items-center gap-2 text-xs text-slate-300">
          <span className="h-2 w-4 rounded bg-emerald-500" /> Bague verte : conduite active
          <span className="ml-2 h-2 w-4 rounded bg-slate-500" /> grise : inactive
        </div>
      </Section>
      <div className="px-3 py-2">
        <SimulatedNote />
        <p className="mt-1 text-[10px] text-slate-500">Scénario : {sim.scenarioId}</p>
      </div>
    </aside>
  );
}
