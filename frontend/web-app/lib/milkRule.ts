/**
 * Milk check rule. The web app applies it itself to the ESP32 readings (verdict and reason), so changing it here is
 * enough. The pH range is set for the prototype's probe calibration, not the textbook value (6.6–6.8).
 * Indicative screening only: it says nothing about microbiological safety.
 */
export const MILK_RULE = {
  ph: { min: 5.0, max: 6.5, label: "pH", unit: "" },
  ec: { min: 3.5, max: 6.0, label: "Conductivité à 25 °C", unit: "mS/cm" },
} as const;

export type IndicatorStatus = "normal" | "low" | "high" | "missing";

export function indicatorStatus(v: number | null | undefined, range: { min: number; max: number }): IndicatorStatus {
  if (v === null || v === undefined) return "missing";
  return v < range.min ? "low" : v > range.max ? "high" : "normal";
}

export const STATUS_LABEL: Record<IndicatorStatus, string> = {
  normal: "dans la plage",
  low: "trop bas",
  high: "trop haut",
  missing: "indisponible",
};

/** What a deviation usually points to (shown next to the indicator). */
export const STATUS_HINT: Record<"ph" | "ec", Partial<Record<IndicatorStatus, string>>> = {
  ph: { low: "Acidification possible (lait qui tourne).", high: "Mammite ou neutralisant ajouté possible.", missing: "Sonde pH non détectée." },
  ec: { low: "Mouillage possible (eau ajoutée).", high: "Mammite ou sel ajouté possible.", missing: "Sonde de conductivité hors du liquide." },
};

/** Verdict computed from the values (used for each history point; the live verdict is the board's own). */
export function milkOk(ph: number | null | undefined, ec: number | null | undefined): boolean | null {
  const a = indicatorStatus(ph, MILK_RULE.ph);
  const b = indicatorStatus(ec, MILK_RULE.ec);
  if (a === "missing" || b === "missing") return false;
  return a === "normal" && b === "normal";
}

/** Short reason for an abnormal verdict, e.g. "pH haut 6.71" (null when the milk is normal). */
export function milkReason(ph: number | null | undefined, ec: number | null | undefined): string | null {
  const parts: string[] = [];
  const a = indicatorStatus(ph, MILK_RULE.ph);
  const b = indicatorStatus(ec, MILK_RULE.ec);
  if (a === "missing") parts.push("pH indisponible");
  else if (a !== "normal") parts.push(`pH ${a === "low" ? "bas" : "haut"} ${ph!.toFixed(2)}`);
  if (b === "missing") parts.push("conductivité indisponible");
  else if (b !== "normal") parts.push(`conductivité ${b === "low" ? "basse" : "haute"} ${ec!.toFixed(2)}`);
  return parts.length ? parts.join(", ") : null;
}
