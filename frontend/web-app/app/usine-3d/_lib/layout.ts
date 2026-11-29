// Implantation 3D (mètres, Y vers le haut) et réseau de tuyauteries.
import { CIP_PHASES } from "./engine";
import type { Fluid, SimState } from "./types";

export type V3 = [number, number, number];

export const POS = {
  truck: [-52, 0, 6] as V3,
  coupling: [-43, 0, 6] as V3,
  p101: [-40.5, 0, 6] as V3,
  tk101: [-35.5, 0, -1.5] as V3,
  p102: [-31.75, 0, -1.5] as V3,
  cipTanks: [
    [-29, 0, -8],
    [-27, 0, -8],
    [-25, 0, -8],
  ] as V3[],
  p901: [-23.2, 0, -6.6] as V3,
  cip901: [-27, 0, -4.6] as V3,
  tk301: [-19.5, 0, -1.5] as V3,
  p301: [-16.75, 0, -1.5] as V3,
  e301: [-6.5, 0, -1.9] as V3,
  e310: [-11.5, 0, -5.6] as V3,
  tk310: [-7.6, 0, -5.6] as V3,
  p310: [-9.2, 0, -5.6] as V3,
  cp301: [-14.6, 0, 2.9] as V3,
  fdv: [0, 1.6, 3.4] as V3,
  tk401: [9.5, 0, -2.5] as V3,
  p402: [12, 0, -2.5] as V3,
  ch401: [9, 0, -7.2] as V3,
  p401: [12, 0, -4.2] as V3,
  tanks: [
    [19, 0, -7],
    [25, 0, -7],
    [31, 0, -7],
  ] as V3[],
  station2: [38, 0, -7.5] as V3,
  release: [45, 0, -2.5] as V3,
  gate: [46, 0, 4] as V3,
};

export interface PipeDef {
  id: string;
  points: V3[];
  fluid: Fluid;
  radius?: number;
  curve?: boolean;
  hose?: boolean;
  supports?: boolean;
  selectable?: boolean;
}

const H = 1.6;
const tx = (i: number) => POS.tanks[i][0];

export const PIPES: PipeDef[] = [
  // Réception
  { id: "HSE-101", hose: true, curve: true, points: [[-45.4, 0.95, 6], [-44.6, 0.35, 6.4], [-43.7, 0.25, 6.3], [-43.15, 0.45, 6]], fluid: "raw", radius: 0.07, selectable: true },
  { id: "L-100", points: [[-42.95, 0.45, 6], [-41.35, 0.45, 6]], fluid: "raw", supports: false },
  { id: "L-101", points: [[-40.95, 1.0, 6], [-40.95, H, 6], [-35.5, H, 6], [-35.5, H, 0.5]], fluid: "raw", selectable: true },
  { id: "L-102", points: [[-35.5, 0.45, -1.5], [-32.6, 0.45, -1.5]], fluid: "raw", supports: false },
  { id: "L-103", points: [[-32.2, 1.0, -1.5], [-32.2, H, -1.5], [-24, H, -1.5]], fluid: "raw" },
  // Station 1 + routage
  { id: "L-205", points: [[-24, H, -1.5], [-20.3, H, -1.5]], fluid: "raw" },
  // Pasteurisation HTST — produit
  { id: "L-301", points: [[-19.5, 0.4, -1.5], [-17.6, 0.45, -1.5]], fluid: "raw", supports: false },
  { id: "L-302", points: [[-17.2, 1.0, -1.5], [-17.2, H, -1.5], [-12.6, H, -1.5], [-12.6, 0.75, -1.5], [-12.05, 0.75, -1.5]], fluid: "raw" },
  {
    id: "HT-301",
    points: [
      [-4.3, 2.05, -0.95],
      [-4.3, 2.05, 1.2],
      [-1.4, 2.05, 1.2],
      [-1.4, 1.0, 1.2],
      [-1.4, 1.0, 3.4],
      [-10, 1.08, 3.4],
      [-10, 1.4, 3.4],
      [-1.4, 1.48, 3.4],
      [-1.4, 1.8, 3.4],
      [-10, 1.88, 3.4],
      [-10, 2.2, 3.4],
      [-1.4, 2.28, 3.4],
      [-0.9, 2.28, 3.4],
      [-0.9, 1.6, 3.4],
      [-0.38, 1.6, 3.4],
    ],
    fluid: "hot",
    selectable: true,
    supports: false,
  },
  { id: "L-303", points: [[0.38, 1.6, 3.4], [1.2, 1.6, 3.4], [1.2, 0.55, 3.4], [1.2, 0.55, 0.1], [-6.7, 0.55, 0.1], [-6.7, 0.55, -0.6], [-6.7, 0.75, -0.6], [-6.7, 0.75, -0.95]], fluid: "hot", supports: false },
  { id: "L-304", points: [[0, 1.2, 3.4], [0, 0.3, 3.4], [-19.5, 0.3, 3.4], [-19.5, 0.3, 0.3], [-19.5, 2.9, 0.3], [-19.5, 2.9, -1.5], [-19.5, 2.45, -1.5]], fluid: "rejected", selectable: true, supports: false },
  { id: "L-306", points: [[-12.05, 2.05, -2.3], [-12.5, 2.05, -2.3], [-12.5, 3.1, -2.3], [-0.65, 3.1, -2.3], [-0.65, 3.1, -1.5], [-0.65, 2.05, -1.5], [-0.98, 2.05, -1.5]], fluid: "pasteurized", supports: false },
  { id: "L-305", points: [[-4.3, 0.75, -0.95], [-4.3, 0.75, -0.4], [-4.3, H, -0.4], [7.0, H, -0.4], [7.0, H, -2.5], [7.9, H, -2.5]], fluid: "cooled" },
  // Groupe eau chaude (vapeur → eau chaude)
  { id: "L-311", points: [[-7.6, 0.42, -5.6], [-8.35, 0.45, -5.6]], fluid: "hotwater", supports: false, radius: 0.06 },
  { id: "L-312", points: [[-8.75, 1.0, -5.6], [-8.75, 1.4, -5.6], [-8.75, 1.4, -5.2], [-9.6, 1.4, -5.2], [-9.6, 0.75, -5.2], [-10.38, 0.75, -5.2]], fluid: "hotwater", supports: false, radius: 0.06 },
  { id: "L-313", points: [[-10.38, 2.05, -5.2], [-9.9, 2.05, -5.2], [-9.9, 2.6, -5.2], [-9.9, 2.6, -3.6], [-4.3, 2.6, -3.6], [-4.3, 0.75, -3.6], [-4.3, 0.75, -2.85]], fluid: "hotwater", supports: false, radius: 0.06 },
  { id: "L-314", points: [[-6.7, 2.05, -2.85], [-6.7, 2.05, -5.6], [-7.6, 2.05, -5.6], [-7.6, 1.85, -5.6]], fluid: "hotwater", supports: false, radius: 0.06 },
  { id: "L-315", points: [[-13.2, 4.2, -14.2], [-13.2, 4.2, -6.0], [-13.2, 2.05, -6.0], [-12.65, 2.05, -6.0]], fluid: "steam", supports: false, radius: 0.06 },
  { id: "L-316", points: [[-12.65, 0.75, -6.0], [-13.2, 0.75, -6.0], [-13.2, 0.25, -6.0]], fluid: "water", supports: false, radius: 0.035 },
  { id: "L-317", points: [[-21, 4.2, -14.2], [4, 4.2, -14.2]], fluid: "steam", supports: false, radius: 0.09 },
  // Eau glacée : section refroidissement E-301 + double enveloppe TK-401
  { id: "L-411", points: [[10.2, 0.45, -6.3], [12, 0.45, -6.3], [12, 0.45, -5.05]], fluid: "water", radius: 0.06, supports: false },
  { id: "L-412", points: [[12, 1.0, -4.65], [12, 1.25, -4.65], [0.2, 1.25, -4.65], [0.2, 1.25, -2.3], [0.2, 0.75, -2.3], [-0.98, 0.75, -2.3]], fluid: "water", radius: 0.06, supports: false },
  { id: "L-413", points: [[-0.98, 2.05, -2.3], [0.5, 2.05, -2.3], [0.5, 2.05, -5.6], [7.8, 2.05, -5.6], [7.8, 1.2, -5.6], [7.8, 1.2, -6.3]], fluid: "water", radius: 0.06, supports: false },
  { id: "L-414", points: [[8.4, 0.7, -6.3], [8.4, 0.7, -4.0]], fluid: "water", radius: 0.05, supports: false },
  { id: "L-415", points: [[9.0, 3.0, -4.0], [9.0, 3.0, -6.0], [9.0, 1.2, -6.0], [9.0, 1.2, -6.3]], fluid: "water", radius: 0.05, supports: false },
  // Tank tampon → stockage
  { id: "L-401", points: [[9.5, 0.45, -2.5], [11.15, 0.45, -2.5]], fluid: "cooled", supports: false },
  { id: "L-403", points: [[11.55, 1.0, -2.5], [11.55, H, -2.5], [13.2, H, -2.5], [13.2, H, -1.5], [15, H, -1.5]], fluid: "cooled" },
  // Station NEP (nettoyage en place)
  { id: "L-901", points: [[-29, 0.4, -8], [-29, 0.4, -6.6]], fluid: "water", radius: 0.06, supports: false },
  { id: "L-905", points: [[-27, 0.4, -8], [-27, 0.4, -6.6]], fluid: "caustic", radius: 0.06, supports: false },
  { id: "L-906", points: [[-25, 0.4, -8], [-25, 0.4, -6.6]], fluid: "acid", radius: 0.06, supports: false },
  { id: "L-904", points: [[-29, 0.4, -6.6], [-24.05, 0.45, -6.6]], fluid: "water", radius: 0.07, supports: false },
  { id: "L-902", points: [[-23.6, 1.0, -6.6], [-23.6, 3.3, -6.6], [-19.2, 3.3, -6.6], [-19.2, 3.3, -1.5], [-19.2, 2.5, -1.5]], fluid: "water", radius: 0.07, selectable: true, supports: false },
  { id: "L-903", points: [[9.5, 0.3, -2.5], [6.8, 0.3, -2.5], [6.8, 0.3, -11], [-25, 0.3, -11], [-25, 0.3, -9.3], [-25, 1.4, -9.3], [-25, 1.4, -8.68]], fluid: "water", radius: 0.07, selectable: true, supports: false },
  // Stockage
  { id: "L-402", points: [[15, H, -1.5], [tx(2), H, -1.5]], fluid: "cooled", selectable: true },
  ...[0, 1, 2].map((i) => ({ id: `L-5${i + 1}1`, points: [[tx(i), H, -1.5], [tx(i), H, -4.75]] as V3[], fluid: "cooled" as Fluid, supports: false })),
  ...[0, 1, 2].map((i) => ({ id: `L-5${i + 1}2`, points: [[tx(i), 0.55, -7], [tx(i), 0.55, -10.2]] as V3[], fluid: "cooled" as Fluid, supports: false })),
  { id: "L-500", points: [[tx(0), 0.55, -10.2], [37.0, 0.55, -10.2]], fluid: "cooled", supports: false },
  // Station 2
  { id: "L-601", points: [[37.0, 0.55, -10.2], [37.0, 1.05, -10.2], [37.0, 1.05, -7.5], [37.34, 1.05, -7.5]], fluid: "cooled", radius: 0.03, selectable: true, supports: false },
  { id: "L-602", points: [[37.66, 1.05, -7.5], [37.85, 1.05, -7.5], [37.85, 1.05, -7.08]], fluid: "cooled", radius: 0.025, supports: false },
];

export interface PipeState {
  active: boolean;
  fluid: Fluid;
}

/** État de chaque tuyauterie, dérivé des positions de vannes, des pompes et de l'étape. */
export function pipeStates(s: SimState): Record<string, PipeState> {
  const ph = s.phys;
  const st = s.proc.stage;
  const v = (id: string) => s.valves[id].open && s.valves[id].moving <= 0;
  const on = (id: string) => s.pumps[id].running;
  const forward = v("FDV-301");
  const b = s.batches[s.proc.batchIndex];
  const reception = ph.receptionFlow > 0;
  const feed = st === 2 && ph.feedFlow > 0;
  const s2Sample = st === 5 && (s.proc.sub === "sample" || s.proc.sub === "measure") && s.proc.phaseTime < 5 && s.valves["SV-601"].open && s.running;
  const r: Record<string, PipeState> = {};
  const set = (id: string, active: boolean, fluid?: Fluid) => (r[id] = { active: active && !s.emergency, fluid: fluid ?? PIPES.find((p) => p.id === id)!.fluid });
  PIPES.forEach((p) => set(p.id, false));
  if (s.cip.active) {
    // Circuit NEP : cuve de la phase → pompe P-901 → bac de lancement → pasteurisateur → tank tampon → retour
    const phase = CIP_PHASES[s.cip.phase];
    const f = phase.fluid as Fluid;
    const branch = { "TK-901": "L-901", "TK-902": "L-905", "TK-903": "L-906" }[phase.tank];
    const flowing = on("P-901") && on("P-301");
    [branch, "L-904", "L-902", "L-301", "L-302", "HT-301", "L-306", "L-305", "L-903"].forEach((id) => set(id, flowing, f));
    set(forward ? "L-303" : "L-304", flowing, f);
    const heat = on("P-310");
    ["L-311", "L-312", "L-313", "L-314"].forEach((id) => set(id, heat));
    ["L-315", "L-316", "L-317"].forEach((id) => set(id, heat && s.valves["TCV-310"].open));
    return r;
  }
  set("HSE-101", reception);
  set("L-100", reception);
  set("L-101", reception);
  set("L-102", feed && ph.transferFlow > 0);
  set("L-103", feed && ph.transferFlow > 0);
  set("L-205", feed && ph.transferFlow > 0);
  set("L-301", feed);
  set("L-302", feed);
  set("HT-301", feed, ph.holdEndTemp >= s.rules.requiredTemp ? "hot" : "raw");
  set("L-303", feed && forward);
  set("L-304", feed && !forward);
  set("L-306", feed && forward);
  set("L-305", feed && forward && v("V-305"));
  const hw = st === 2 && on("P-310");
  ["L-311", "L-312", "L-313", "L-314"].forEach((id) => set(id, hw));
  const steam = st === 2 && s.valves["TCV-310"].open && s.valves["TCV-310"].opening > 0;
  set("L-315", steam);
  set("L-316", steam);
  set("L-317", steam);
  const iw = st >= 2 && st <= 4 && on("P-401");
  ["L-411", "L-412", "L-413"].forEach((id) => set(id, iw));
  const jacket = iw && (st === 3 || st === 4 || (feed && forward));
  set("L-414", jacket);
  set("L-415", jacket);
  set("L-401", ph.storageFlow > 0);
  set("L-403", ph.storageFlow > 0);
  set("L-402", ph.storageFlow > 0);
  ["T-501", "T-502", "T-503"].forEach((tid, i) => {
    set(`L-5${i + 1}1`, ph.storageFlow > 0 && b?.targetTank === tid);
    set(`L-5${i + 1}2`, s2Sample && b?.tankId === tid && v(s.tanks[tid].outletValve!));
  });
  set("L-500", s2Sample);
  set("L-601", s2Sample);
  set("L-602", s2Sample);
  return r;
}

export const FLUID_COLORS: Record<Fluid, string> = {
  raw: "#f7f5ee",
  preheated: "#ffd59a",
  pasteurized: "#ffc266",
  steam: "#d9dee4",
  hot: "#ff8a2a",
  cooled: "#9fdcff",
  water: "#2f7bff",
  hotwater: "#ff4d1a",
  rejected: "#ff2d2d",
  caustic: "#b26bff",
  acid: "#e8e04a",
};

export const FLUID_LABELS: Record<Fluid, string> = {
  raw: "Lait cru",
  preheated: "Lait préchauffé (régénération)",
  pasteurized: "Lait pasteurisé (côté régénération)",
  steam: "Vapeur",
  hot: "Lait chaud",
  cooled: "Lait refroidi",
  water: "Eau glacée",
  hotwater: "Eau chaude (fluide chauffant)",
  rejected: "Lait rejeté / dérivé",
  caustic: "Soude (NEP)",
  acid: "Acide (NEP)",
};
