/** Landing copy and per-stage theme. The four "flavours" of the carousel are the four stages of the milk line. */

const proxy = (id: string, w: number) =>
  `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent(
    `https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261128_${id}.png`,
  )}&w=${w}&q=90`;

export type Stage = {
  name: string;
  short: string; // label on the carton band
  hero: string; // page background
  deep: string; // card band, icons, carton band
  pill: string;
  sh: string; // pill drop shadow
  cloud: string; // cloud on the carton label
  art: string;
};

export const STAGES: Stage[] = [
  { name: "Réception", cloud: "#82C4EC", short: "RÉCEPTION", hero: "#FBE3A0", deep: "#5B93BA", pill: "#1E2A3A", sh: "#0e1622", art: proxy("094750_a84bfc6b-f01b-410a-85f8-3c966c625801", 2048) },
  { name: "Pasteurisation", cloud: "#FD855C", short: "PASTEURISÉ", hero: "#FBD3B8", deep: "#F07A4F", pill: "#E8693E", sh: "#1E2A3A", art: proxy("094754_2e6ec8e3-d94e-4b77-bd4d-61281f161d52", 2048) },
  { name: "Stockage froid", cloud: "#5B93BA", short: "STOCKAGE", hero: "#BFDDF2", deep: "#2E5E86", pill: "#2E5E86", sh: "#1E2A3A", art: proxy("094759_82cf29f3-9ae8-48cb-9d17-e69dba82eb0d", 2048) },
  { name: "Libération du lot", cloud: "#E0607A", short: "LIBÉRATION", hero: "#D9B49A", deep: "#8A5A44", pill: "#6B4330", sh: "#1E2A3A", art: proxy("094802_a4a8a4cd-fe3a-45f3-8aaa-7923dd61e3d8", 2048) },
];

export const INTRO_LINES = ["Lait cru", "sous", "contrôle"];
export const SIDE_TAGS = ["MilQ"];

export const STORY = {
  title: ["MilQ ? Un jumeau numérique ?", "Pourquoi tout ce bruit ?"],
  aside: "(des capteurs partout, aucune vache dérangée)",
  finale: ["De la citerne", "à la cuve."],
};

export type CardIcon = "drops" | "thermo" | "check" | "twin";
export const CARDS: { band: string; text: string; icon: CardIcon }[] = [
  { band: "Dépistage", text: "pH, conductivité et température mesurés à l’arrivée de chaque citerne.", icon: "drops" },
  { band: "Pasteurisation", text: "72 °C pendant 15 s, vanne de dérivation verrouillée en cas d’écart.", icon: "thermo" },
  { band: "Traçabilité", text: "Chaque lot suivi de la citerne à la cuve, avec tout son historique.", icon: "check" },
  { band: "Jumeau 3D", text: "Toute la ligne en 3D, en direct sur le tableau de bord.", icon: "twin" },
];
