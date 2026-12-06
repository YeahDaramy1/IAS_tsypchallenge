import type { RawProfile } from "./types";

export interface BatchSeed {
  id: string;
  farm: string;
  supplier: string;
  volume: number;
  raw: RawProfile;
  post: RawProfile;
  heatingFault?: boolean;
  exchangerFault?: boolean;
  targetTank: string;
}

export interface Scenario {
  id: number;
  name: string;
  description: string;
  batches: BatchSeed[];
}

const NORMAL_RAW: RawProfile = { ph: 6.7, ec25: 4.75, temp: 4.6, turbV: 2.1 };
const NORMAL_POST: RawProfile = { ph: 6.71, ec25: 4.8, temp: 3.9, turbV: 2.05 };

export const SCENARIOS: Scenario[] = [
  {
    id: 1,
    name: "1 · Lot normal complet",
    description: "Appuyez sur « MilkScan AI : lait ACCEPTÉ » : le lot traverse les 7 étapes jusqu'à la libération.",
    batches: [
      { id: "LOT-001", farm: "Ferme El Amel (Béja)", supplier: "Coopérative Laitière du Nord", volume: 3000, raw: NORMAL_RAW, post: NORMAL_POST, targetTank: "T-501" },
    ],
  },
  {
    id: 2,
    name: "2 · Lait refusé par MilkScan AI",
    description: "MilkScan AI signale un lait anormal : appuyez sur « Lait refusé » — le camion repart sans être dépoté.",
    batches: [
      {
        id: "LOT-001",
        farm: "Ferme Oued Zarga",
        supplier: "Collecteur indépendant B. Salem",
        volume: 2600,
        raw: { ph: 6.28, ec25: 6.95, temp: 9.1, turbV: 1.7 },
        post: NORMAL_POST,
        targetTank: "T-501",
      },
    ],
  },
  {
    id: 3,
    name: "3 · Échec de pasteurisation → dérivation",
    description: "Défaut d'alimentation vapeur du groupe eau chaude : la température de chambrage chute, la vanne de dérivation renvoie le lait au bac de lancement.",
    batches: [
      { id: "LOT-001", farm: "Ferme Ennour (Mateur)", supplier: "Coopérative Laitière du Nord", volume: 3000, raw: NORMAL_RAW, post: NORMAL_POST, heatingFault: true, targetTank: "T-501" },
    ],
  },
  {
    id: 4,
    name: "4 · Vérification requise → en attente",
    description: "Après pasteurisation, la vérification post-procédé est « à surveiller » : le lot reste EN ATTENTE d'une analyse de laboratoire.",
    batches: [
      { id: "LOT-001", farm: "Ferme Sidi Thabet", supplier: "Centre de collecte Ariana", volume: 2800, raw: NORMAL_RAW, post: { ph: 6.46, ec25: 5.1, temp: 4.2, turbV: 2.0 }, targetTank: "T-501" },
    ],
  },
  {
    id: 5,
    name: "5 · Plusieurs lots → cuves séparées",
    description: "Trois lots successifs (LOT-001/002/003) sont stockés dans trois cuves distinctes, sans mélange.",
    batches: [
      { id: "LOT-001", farm: "Ferme El Amel (Béja)", supplier: "Coopérative Laitière du Nord", volume: 3000, raw: NORMAL_RAW, post: NORMAL_POST, targetTank: "T-501" },
      { id: "LOT-002", farm: "Ferme Ennour (Mateur)", supplier: "Coopérative Laitière du Nord", volume: 2400, raw: { ph: 6.66, ec25: 4.9, temp: 5.2, turbV: 2.2 }, post: { ph: 6.68, ec25: 4.95, temp: 4.0, turbV: 2.1 }, targetTank: "T-502" },
      { id: "LOT-003", farm: "Ferme Sidi Thabet", supplier: "Centre de collecte Ariana", volume: 3400, raw: { ph: 6.74, ec25: 4.6, temp: 4.1, turbV: 2.0 }, post: { ph: 6.73, ec25: 4.62, temp: 3.8, turbV: 2.0 }, targetTank: "T-503" },
    ],
  },
  {
    id: 6,
    name: "6 · Anomalie de l'échangeur E-301",
    description:
      "En pleine pasteurisation, les plaques de l'échangeur E-301 s'encrassent et le différentiel de pression s'inverse (PDT-301 < 0) : l'échangeur passe en alarme, le lait est dérivé et une alerte part vers le tableau de bord.",
    batches: [
      { id: "LOT-001", farm: "Ferme El Amel (Béja)", supplier: "Coopérative Laitière du Nord", volume: 3000, raw: NORMAL_RAW, post: NORMAL_POST, exchangerFault: true, targetTank: "T-501" },
    ],
  },
];

export const STAGES = [
  { id: "reception", short: "Arrivée & MilkScan AI", name: "Arrivée du camion — décision MilkScan AI", preset: "reception" },
  { id: "unloading", short: "Dépotage", name: "Dépotage vers le tank de réception", preset: "reception" },
  { id: "pasteurization", short: "Pasteurisation", name: "Pasteurisation HTST (régénération, chauffage, chambreur)", preset: "pasteurisateur" },
  { id: "cooling", short: "Refroidissement", name: "Refroidissement post-pasteurisation (eau glacée, tank tampon)", preset: "refroidissement" },
  { id: "storage", short: "Stockage", name: "Stockage en cuves", preset: "stockage" },
  { id: "screening2", short: "MilkScan 2", name: "Station MilkScan AI 2 — vérification post-procédé", preset: "station2" },
  { id: "release", short: "Libération", name: "Libération finale du lot", preset: "liberation" },
] as const;

export function clock(t: number) {
  const base = 6 * 3600; // 06:00:00 simulé
  const s = Math.floor(base + t);
  const hh = String(Math.floor(s / 3600) % 24).padStart(2, "0");
  const mm = String(Math.floor(s / 60) % 60).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}
