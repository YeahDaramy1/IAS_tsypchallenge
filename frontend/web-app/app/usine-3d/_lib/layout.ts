// Implantation 3D (mètres, Y vers le haut) et réseau de tuyauteries.
import type { Fluid, SimState } from "./types";

export type V3 = [number, number, number];

export const POS = {
  truck: [-52, 0, 6] as V3,
  coupling: [-43, 0, 6] as V3,
  p101: [-40.5, 0, 6] as V3,
  tk101: [-35.5, 0, -1.5] as V3,
  p102: [-31.75, 0, -1.5] as V3,
  station1: [-27, 0, 1.2] as V3,
  tk205: [-24, 0, 8.2] as V3,
  tk301: [-19.5, 0, -1.5] as V3,
  p301: [-16.75, 0, -1.5] as V3,
  e301: [-8.4, 0, -1.9] as V3,
  tk310: [-14, 0, -7] as V3,
  p310: [-11, 0, -5] as V3,
  fdv: [0, 1.6, 3.4] as V3,
  p320: [-2.5, 0, -5] as V3,
  ct320: [4.2, 0, -5.5] as V3,
  e401: [9, 0, -1.9] as V3,
  ch401: [9, 0, -6.6] as V3,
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
  { id: "L-202", points: [[-28.6, H, -1.5], [-28.6, H, 0.6], [-28.6, 1.05, 0.6], [-28.6, 1.05, 1.2], [-27.66, 1.05, 1.2]], fluid: "raw", radius: 0.03, supports: false },
  { id: "L-203", points: [[-27.34, 1.05, 1.2], [-27.15, 1.05, 1.2], [-27.15, 1.05, 1.62]], fluid: "raw", radius: 0.025, supports: false },
  { id: "L-204", points: [[-24, H, -1.5], [-24, H, 6.75]], fluid: "rejected" },
  { id: "L-205", points: [[-24, H, -1.5], [-20.3, H, -1.5]], fluid: "raw" },
  // Pasteurisation — produit
  { id: "L-301", points: [[-19.5, 0.4, -1.5], [-17.6, 0.45, -1.5]], fluid: "raw", supports: false },
  { id: "L-302", points: [[-17.2, 1.0, -1.5], [-17.2, H, -1.5], [-12.6, H, -1.5], [-12.6, 0.75, -1.5], [-11.95, 0.75, -1.5]], fluid: "raw" },
  {
    id: "HT-301",
    points: [
      [-11.95, 2.05, -1.5],
      [-12.9, 2.05, -1.5],
      [-12.9, 2.05, 3.4],
      [-12.9, 1.0, 3.4],
      [-2, 1.0, 3.4],
      [-2, 1.4, 3.4],
      [-10, 1.4, 3.4],
      [-10, 1.8, 3.4],
      [-2, 1.8, 3.4],
      [-2, 2.2, 3.4],
      [-10, 2.2, 3.4],
      [-10, 2.6, 3.4],
      [-1.0, 2.6, 3.4],
      [-1.0, 1.6, 3.4],
      [-0.38, 1.6, 3.4],
    ],
    fluid: "hot",
    selectable: true,
    supports: false,
  },
  { id: "L-303", points: [[0.38, 1.6, 3.4], [1.5, 1.6, 3.4], [1.5, 3.0, 3.4], [1.5, 3.0, -1.5], [-4.75, 3.0, -1.5], [-4.75, 2.05, -1.5], [-5.15, 2.05, -1.5]], fluid: "hot", supports: false },
  { id: "L-304", points: [[0, 1.2, 3.4], [0, 0.3, 3.4], [-19.5, 0.3, 3.4], [-19.5, 0.3, 0.3], [-19.5, 2.9, 0.3], [-19.5, 2.9, -1.5], [-19.5, 2.45, -1.5]], fluid: "rejected", selectable: true, supports: false },
  { id: "L-305", points: [[-5.15, 0.75, -1.5], [-4.8, 0.75, -1.5], [-4.8, 0.75, -0.4], [-4.8, H, -0.4], [6.5, H, -0.4], [6.5, H, -1.5], [6.5, 2.05, -1.5], [7.05, 2.05, -1.5]], fluid: "cooled" },
  // Pasteurisation — utilités
  { id: "L-311", points: [[-12.9, 0.6, -7], [-11, 0.6, -7], [-11, 0.6, -6.3], [-11, 0.45, -6.3], [-11, 0.45, -5.85]], fluid: "hotwater", supports: false, radius: 0.06 },
  { id: "L-312", points: [[-11, 1.0, -5.45], [-11, 2.05, -5.45], [-11, 2.05, -3.6], [-12.2, 2.05, -3.6], [-12.2, 2.05, -2.3], [-11.95, 2.05, -2.3]], fluid: "hotwater", radius: 0.06 },
  { id: "L-313", points: [[-11.95, 0.75, -2.3], [-13.6, 0.75, -2.3], [-13.6, 0.75, -4.4], [-13.6, 2.0, -4.4], [-13.6, 2.0, -5.9]], fluid: "hotwater", radius: 0.06 },
  { id: "L-321", points: [[3.3, 0.45, -5], [-1.65, 0.45, -5]], fluid: "water", radius: 0.06, supports: false },
  { id: "L-322", points: [[-2.05, 1.0, -5], [-2.05, 1.3, -5], [-4.75, 1.3, -5], [-4.75, 1.3, -2.3], [-4.75, 0.75, -2.3], [-5.15, 0.75, -2.3]], fluid: "water", radius: 0.06 },
  { id: "L-323", points: [[-5.15, 2.05, -2.3], [-4.75, 2.05, -2.3], [-4.75, 2.5, -2.3], [-4.75, 2.5, -5.6], [3.6, 2.5, -5.6], [3.6, 1.9, -5.6]], fluid: "water", radius: 0.06 },
  // Refroidissement
  { id: "L-401", points: [[10.95, 0.75, -1.5], [11.6, 0.75, -1.5], [11.6, H, -1.5], [15, H, -1.5]], fluid: "cooled" },
  { id: "L-411", points: [[10.2, 0.45, -5.7], [12, 0.45, -5.7], [12, 0.45, -5.05]], fluid: "water", radius: 0.06, supports: false },
  { id: "L-412", points: [[12, 1.0, -4.65], [12, 2.05, -4.65], [12, 2.05, -2.3], [10.95, 2.05, -2.3]], fluid: "water", radius: 0.06 },
  { id: "L-413", points: [[7.05, 0.75, -2.3], [6.6, 0.75, -2.3], [6.6, 0.75, -4.6], [7.8, 0.75, -4.6], [7.8, 0.75, -5.7]], fluid: "water", radius: 0.06, supports: false },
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
  const sub = s.proc.sub;
  const v = (id: string) => s.valves[id].open && s.valves[id].moving <= 0;
  const on = (id: string) => s.pumps[id].running;
  const forward = v("FDV-301");
  const b = s.batches[s.proc.batchIndex];
  const reception = ph.receptionFlow > 0;
  const quarantine = st === 1 && sub === "quarantine" && ph.transferFlow > 0;
  const feed = st === 2 && ph.feedFlow > 0;
  const s1Sample = st === 1 && (sub === "sample" || sub === "measure") && s.proc.phaseTime < 5 && s.valves["SV-201"].open && s.running;
  const s2Sample = st === 5 && (sub === "sample" || sub === "measure") && s.proc.phaseTime < 5 && s.valves["SV-601"].open && s.running;
  const cooledFlow = (feed && forward) || (st === 3 && s.running) || ph.storageFlow > 0;
  const r: Record<string, PipeState> = {};
  const set = (id: string, active: boolean, fluid?: Fluid) => (r[id] = { active: active && !s.emergency, fluid: fluid ?? PIPES.find((p) => p.id === id)!.fluid });
  set("HSE-101", reception);
  set("L-100", reception);
  set("L-101", reception);
  set("L-102", quarantine || (feed && ph.transferFlow > 0), quarantine ? "rejected" : "raw");
  set("L-103", quarantine || (feed && ph.transferFlow > 0), quarantine ? "rejected" : "raw");
  set("L-202", s1Sample);
  set("L-203", s1Sample);
  set("L-204", quarantine);
  set("L-205", feed && ph.transferFlow > 0);
  set("L-301", feed);
  set("L-302", feed);
  set("HT-301", feed, ph.holdEndTemp >= s.rules.requiredTemp ? "hot" : "raw");
  set("L-303", feed && forward);
  set("L-304", feed && !forward);
  set("L-305", cooledFlow && v("V-305"));
  const hw = st === 2 && on("P-310");
  set("L-311", hw);
  set("L-312", hw && s.valves["TCV-310"].open);
  set("L-313", hw && s.valves["TCV-310"].open);
  const cw = st === 2 && on("P-320");
  set("L-321", cw);
  set("L-322", cw);
  set("L-323", cw);
  const iw = (st === 3 || st === 4) && on("P-401");
  set("L-411", iw);
  set("L-412", iw);
  set("L-413", iw);
  set("L-401", (st === 3 && v("V-401") && s.running) || ph.storageFlow > 0);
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
  hot: "#ff8a2a",
  cooled: "#9fdcff",
  water: "#2f7bff",
  hotwater: "#ff4d1a",
  rejected: "#ff2d2d",
};

export const FLUID_LABELS: Record<Fluid, string> = {
  raw: "Lait cru",
  hot: "Lait chaud",
  cooled: "Lait refroidi",
  water: "Eau (refroidissement / glacée)",
  hotwater: "Eau chaude (fluide chauffant)",
  rejected: "Lait rejeté / dérivé",
};
