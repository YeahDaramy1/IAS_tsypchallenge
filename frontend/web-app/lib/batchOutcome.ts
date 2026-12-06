// Classement des lots en fin de traitement : lots bons (libérés) et lots affectés (rejetés ou bloqués).
// Partagé par le tableau de bord (instantané de l'API) et le jumeau 3D (état de la simulation).

export interface BatchOutcomeInput {
  id: string;
  farm: string;
  volume: number;
  /** Décision MilkScan AI à la réception : "ACCEPTÉ" | "REFUSÉ" | null */
  milkscan: string | null;
  /** Statut de pasteurisation : "conforme", "non conforme"... */
  pasteurization: string;
  diversions: number;
  /** Litres envoyés en avant pendant l'anomalie de l'échangeur E-301 (lait exposé). */
  exposedVolume?: number;
  /** Vérification post-procédé : "CONFORME", "NON_CONFORME", "labo conforme"... */
  verification: string | null;
  /** "LIBÉRÉ" | "REJETÉ" | "EN_ATTENTE" | "À VENIR" */
  release: string;
  stages: string[];
}

export type Outcome = "good" | "affected" | "pending";

export function batchOutcome(b: BatchOutcomeInput): Outcome {
  if (b.release === "LIBÉRÉ") return "good";
  if (b.release === "REJETÉ") return "affected";
  // Bloqué à la libération : exigences non satisfaites (étape 7 en avertissement)
  if (b.release === "EN_ATTENTE" && b.stages[6] === "warning") return "affected";
  return "pending";
}

/** Raisons lisibles (en français ; traduites à l'affichage). */
export function batchReasons(b: BatchOutcomeInput): string[] {
  const r: string[] = [];
  if (b.milkscan === "REFUSÉ") r.push("Refusé par MilkScan AI à la réception");
  if ((b.exposedVolume ?? 0) > 0)
    r.push(`Exposé à l'anomalie de l'échangeur E-301 : ${Math.round(b.exposedVolume!).toLocaleString("fr-FR")} L`);
  if (b.pasteurization === "non conforme") r.push("Pasteurisation non conforme");
  if (b.diversions > 0) r.push(b.diversions === 1 ? "1 dérivation à la pasteurisation" : `${b.diversions} dérivations à la pasteurisation`);
  const v = b.verification ?? "";
  if (v === "NON_CONFORME" || v.endsWith("non conforme")) r.push("Vérification post-procédé non conforme");
  if (!r.length) r.push(batchOutcome(b) === "good" ? "Toutes les exigences de libération sont satisfaites" : "Exigences de libération non satisfaites");
  return r;
}

export function sortBatches<T extends BatchOutcomeInput>(batches: T[]) {
  const good: T[] = [];
  const affected: T[] = [];
  for (const b of batches) {
    const o = batchOutcome(b);
    if (o === "good") good.push(b);
    else if (o === "affected") affected.push(b);
  }
  const vol = (l: T[]) => l.reduce((n, b) => n + b.volume, 0);
  return { good, affected, goodVolume: vol(good), affectedVolume: vol(affected), pending: batches.length - good.length - affected.length };
}
