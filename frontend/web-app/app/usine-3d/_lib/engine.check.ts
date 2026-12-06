// Vérification headless et déterministe du moteur de simulation (6 scénarios + règles de sûreté).
// Exécution : npm run test:usine3d
import assert from "node:assert/strict";
import { createInitialState, decideMilkscan, startCip, tick, DT, stepToNextStage, CIP_TOTAL } from "./engine";
import type { SimState } from "./types";

/** Simule l'opérateur : il reporte la décision MilkScan AI dès que le camion est à quai. */
const autoDecide = (s: SimState) => {
  if (s.proc.stage === 0 && s.proc.sub === "decision") decideMilkscan(s, s.scenarioId !== 2);
};
function run(id: number, hook: (s: SimState) => void = () => {}, maxSteps = 20000) {
  const s = createInitialState(id);
  s.started = true;
  s.running = true;
  for (let i = 0; i < maxSteps && !s.finished; i++) {
    tick(s, DT);
    autoDecide(s);
    hook(s);
  }
  return s;
}
const ok = (name: string) => console.log(`✔ ${name}`);

// 1. Lot normal complet
let s = run(1);
assert.equal(s.finished, true);
assert.equal(s.batches[0].release, "LIBÉRÉ");
assert.equal(s.batches[0].tankId, "T-501");
assert.ok(s.batches[0].stages.every((x) => x === "done"));
assert.ok(s.batches[0].pasteurization.minForwardTemp! >= 72);
ok("Scénario 1 : lot normal → LIBÉRÉ");

// Déterminisme : deux exécutions identiques donnent le même état
assert.deepEqual(JSON.stringify(run(1)), JSON.stringify(s));
ok("Déterminisme");

// 2. Lait refusé par MilkScan AI → camion non dépoté
s = run(2);
assert.equal(s.batches[0].milkscan?.decision, "REFUSÉ");
assert.equal(s.batches[0].release, "REJETÉ");
assert.equal(s.tanks["TK-101"].volume, 0);
assert.equal(s.batches[0].pasteurization.status, "non commencée");
ok("Scénario 2 : refus MilkScan AI → aucun dépotage, jamais pasteurisé");

// Sans décision MilkScan AI, rien n'entre dans l'usine
s = createInitialState(1);
s.started = s.running = true;
for (let i = 0; i < 2000; i++) tick(s, DT);
assert.equal(s.proc.stage, 0);
assert.equal(s.proc.status, "hold");
assert.equal(s.tanks["TK-101"].volume, 0);
ok("Attente de la décision MilkScan AI (aucun dépotage sans acceptation)");

// Nettoyage NEP : refusé pendant la production, accepté ligne vide, ligne propre à la fin
s = run(1);
assert.equal(s.line, "à nettoyer");
assert.equal(startCip(s), null);
for (let i = 0; i < (CIP_TOTAL + 5) / DT; i++) tick(s, DT);
assert.equal(s.cip.active, false);
assert.equal(s.line, "propre");
assert.equal(s.cip.cycles, 1);
s = run(1, () => {}, 300);
assert.equal(s.proc.stage, 2);
assert.notEqual(startCip(s), null);
ok("Nettoyage NEP : interdit ligne pleine, cycle complet → ligne propre");

// 3. Échec de pasteurisation : sans correction, le lait ne passe jamais en avant
s = run(3, () => {}, 6000);
assert.equal(s.proc.status, "diverting");
assert.equal(s.valves["FDV-301"].open, false);
const fwdBlocked = s.batches[0].pasteurization.forwardVolume;
for (let i = 0; i < 500; i++) tick(s, DT);
assert.equal(s.batches[0].pasteurization.forwardVolume, fwdBlocked, "aucun volume en avant pendant la dérivation");
// avec correction du défaut
s = run(3, (st) => {
  if (st.fault === "active" && st.proc.status === "diverting" && st.proc.phaseTime > 60) st.fault = "cleared";
});
assert.equal(s.batches[0].release, "LIBÉRÉ");
assert.ok(s.batches[0].pasteurization.diversions >= 1);
assert.ok(s.batches[0].pasteurization.minForwardTemp! >= 72);
ok("Scénario 3 : dérivation bloque le passage avant ; reprise après correction");

// 4. Vérification labo requise → en attente
s = run(4, () => {}, 3000);
assert.equal(s.proc.status, "hold");
assert.equal(s.batches[0].screening2?.decision, "VERIF_LABO");
assert.equal(s.batches[0].release, "EN_ATTENTE");
ok("Scénario 4 : vérification labo requise → EN ATTENTE");

// 5. Plusieurs lots → cuves séparées
s = run(5);
assert.deepEqual(
  s.batches.map((b) => [b.release, b.tankId]),
  [
    ["LIBÉRÉ", "T-501"],
    ["LIBÉRÉ", "T-502"],
    ["LIBÉRÉ", "T-503"],
  ],
);
ok("Scénario 5 : 3 lots dans 3 cuves distinctes");

// Mélange interdit
s = run(
  5,
  (st) => {
    if (st.proc.batchIndex === 1 && st.batches[1].targetTank === "T-502") st.batches[1].targetTank = "T-501";
  },
  4000,
);
assert.equal(s.proc.status, "blocked");
assert.equal(s.tanks["T-501"].batchId, "LOT-001");
assert.equal(s.tanks["T-501"].volume, 3000);
ok("Mélange de lots bloqué");

// Débit trop élevé → temps de chambrage insuffisant → dérivation
s = run(1, (st) => {
  if (st.proc.stage === 2) st.pumps["P-301"].speed = 115;
}, 3000);
assert.equal(s.proc.status, "diverting");
ok("Débit 115 % → chambrage < 15 s → dérivation");

// Pas à pas
s = createInitialState(1);
s.started = s.running = s.paused = true;
const stages: number[] = [];
while (!s.finished && stages.length < 10) {
  stepToNextStage(s);
  autoDecide(s);
  stages.push(s.proc.stage);
}
assert.deepEqual(stages, [0, 1, 2, 3, 4, 5, 6, 6]);
ok("Étape suivante (pas à pas)");

// Pause : aucune progression
s = createInitialState(1);
s.started = s.running = true;
s.paused = true;
tick(s);
assert.equal(s.time, 0);
ok("Pause fige la simulation");
// 6. Anomalie de l'échangeur E-301 : alarme, PDT-301 en alarme, la ligne CONTINUE (pas de dérivation automatique) ;
//    le lait envoyé en avant pendant l'anomalie est exposé → lot affecté (REJETÉ) ; réparé tôt → moins de lait exposé
s = createInitialState(6);
s.started = s.running = true;
for (let i = 0; i < 20000 && s.exchanger !== "active"; i++) {
  tick(s, DT);
  autoDecide(s);
}
assert.equal(s.exchanger, "active");
assert.equal(s.sensors["PDT-301"].inAlarm, true);
assert.ok(s.sensors["PDT-301"].value < 0);
assert.notEqual(s.proc.status, "diverting", "la ligne continue malgré l'anomalie");
assert.ok(s.events.some((e) => e.level === "alarm" && e.equipmentId === "E-301"));
const exp0 = s.batches[0].pasteurization.exposedVolume;
for (let i = 0; i < 50; i++) tick(s, DT);
assert.ok(s.batches[0].pasteurization.exposedVolume > exp0, "le lait continue d'avancer et s'accumule comme exposé");
s = run(6, () => {});
assert.equal(s.batches[0].release, "REJETÉ", "lot exposé jamais réparé : affecté");
assert.ok(s.batches[0].pasteurization.exposedVolume > 0);
const exposedNoRepair = s.batches[0].pasteurization.exposedVolume;
s = run(6, (st) => {
  if (st.exchanger === "active") st.exchanger = "cleared"; // réparé dès l'alerte
});
assert.equal(s.sensors["PDT-301"].inAlarm, false);
assert.ok(s.batches[0].pasteurization.exposedVolume < exposedNoRepair, "réparé tôt : moins de lait exposé");
ok("Scénario 6 : anomalie échangeur → alarme, la ligne continue, lait exposé → lot affecté ; réparation possible");

console.log("Tous les contrôles du moteur sont passés.");
