// Vérification headless et déterministe du moteur de simulation (5 scénarios + règles de sûreté).
// Exécution : npm run test:usine3d
import assert from "node:assert/strict";
import { createInitialState, tick, DT, stepToNextStage } from "./engine";
import type { SimState } from "./types";

function run(id: number, hook: (s: SimState) => void = () => {}, maxSteps = 20000) {
  const s = createInitialState(id);
  s.started = true;
  s.running = true;
  for (let i = 0; i < maxSteps && !s.finished; i++) {
    tick(s, DT);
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

// 2. Lait cru anormal → quarantaine
s = run(2);
assert.equal(s.batches[0].screening1?.decision, "REJETER");
assert.equal(s.batches[0].release, "REJETÉ");
assert.ok(Math.abs(s.tanks["TK-205"].volume - 2600) < 1e-6);
assert.equal(s.batches[0].pasteurization.status, "non commencée");
ok("Scénario 2 : rejet station 1 → quarantaine, jamais pasteurisé");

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
  stages.push(s.proc.stage);
}
assert.deepEqual(stages, [1, 2, 3, 4, 5, 6, 6]);
ok("Étape suivante (pas à pas)");

// Pause : aucune progression
s = createInitialState(1);
s.started = s.running = true;
s.paused = true;
tick(s);
assert.equal(s.time, 0);
ok("Pause fige la simulation");
console.log("Tous les contrôles du moteur sont passés.");
