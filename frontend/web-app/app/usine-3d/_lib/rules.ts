import type { Decision1, Decision2, Level, RangeRule, RawProfile, RulesConfig, ScreeningResult } from "./types";

/**
 * Règle de démonstration CONFIGURABLE — non validée.
 * Aucun modèle GOOD/BAD validé n'existe pour les mesures du prototype :
 * les plages ci-dessous sont indicatives et servent uniquement à la démonstration.
 * Les capteurs (pH, CE, turbidité, température) n'établissent PAS la sécurité microbiologique.
 */
export const DEFAULT_RULES: RulesConfig = {
  ph: { usual: [6.6, 6.8], watch: [6.4, 7.0] },
  ec25: { usual: [4.0, 5.5], watch: [3.5, 6.5] },
  tempReception: { usual: [0, 8], watch: [0, 10] },
  tempPost: { usual: [0, 6], watch: [0, 8] },
  alpha: 0.02,
  pasteurProfile: "HTST (illustratif)",
  requiredTemp: 72,
  requiredHold: 15,
  maxStorageTemp: 6,
  hwSetpoint: 80,
};

/** Compression du temps : les transferts de volume sont accélérés pour la démonstration. */
export const VOLUME_TIME_COMPRESSION = 60;
/** Volume interne du chambreur (L) — temps de chambrage = V / Q */
export const HOLDING_TUBE_VOLUME_L = 26;
export const NOMINAL_FEED_FLOW = 6000; // L/h à 100 %
export const RECEPTION_FLOW = 15000; // L/h

export function classify(v: number, r: RangeRule): Level {
  if (v >= r.usual[0] && v <= r.usual[1]) return "habituel";
  if (v >= r.watch[0] && v <= r.watch[1]) return "à surveiller";
  return "anormal";
}

/** EC25 = EC / (1 + α·(T − 25)) */
export function toEc25(ec: number, temp: number, alpha: number) {
  return ec / (1 + alpha * (temp - 25));
}
export function fromEc25(ec25: number, temp: number, alpha: number) {
  return ec25 * (1 + alpha * (temp - 25));
}

const LABELS = { ph: "pH", ec25: "Conductivité (25 °C)", temp: "Température" } as const;

function evaluate(m: RawProfile, rules: RulesConfig, tempRule: RangeRule, time: number) {
  const ec = fromEc25(m.ec25, m.temp, rules.alpha);
  const ec25 = toEc25(ec, m.temp, rules.alpha);
  const levels = {
    ph: classify(m.ph, rules.ph),
    ec25: classify(ec25, rules.ec25),
    temp: classify(m.temp, tempRule),
  };
  const reasons: string[] = [];
  (Object.keys(levels) as (keyof typeof levels)[]).forEach((k) => {
    if (levels[k] !== "habituel") reasons.push(`${LABELS[k]} : ${levels[k]}`);
  });
  const worst: Level = Object.values(levels).includes("anormal")
    ? "anormal"
    : Object.values(levels).includes("à surveiller")
      ? "à surveiller"
      : "habituel";
  return { ph: m.ph, ec, ec25, temp: m.temp, turbV: m.turbV, levels, reasons, time, worst };
}

export function screenRaw(m: RawProfile, rules: RulesConfig, time: number): ScreeningResult<Decision1> {
  const e = evaluate(m, rules, rules.tempReception, time);
  const decision: Decision1 = e.worst === "anormal" ? "REJETER" : e.worst === "à surveiller" ? "EN_ATTENTE" : "ACCEPTER";
  return { ...e, decision };
}

export function screenPost(m: RawProfile, rules: RulesConfig, time: number): ScreeningResult<Decision2> {
  const e = evaluate(m, rules, rules.tempPost, time);
  const decision: Decision2 = e.worst === "anormal" ? "NON_CONFORME" : e.worst === "à surveiller" ? "VERIF_LABO" : "CONFORME";
  return { ...e, decision };
}

export function holdingTimeFor(flowLph: number) {
  if (flowLph <= 0) return 0;
  return HOLDING_TUBE_VOLUME_L / (flowLph / 3600);
}

export const DECISION_LABEL: Record<string, string> = {
  ACCEPTER: "ACCEPTER",
  EN_ATTENTE: "EN ATTENTE (vérification labo)",
  REJETER: "REJETER",
  CONFORME: "CONFORME",
  VERIF_LABO: "VÉRIFICATION LABO REQUISE",
  NON_CONFORME: "NON CONFORME",
};
