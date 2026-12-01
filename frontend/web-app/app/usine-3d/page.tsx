import type { Metadata } from "next";
import UsineLoader from "./_components/UsineLoader";

export const metadata: Metadata = {
  title: "MilkScan AI — Jumeau numérique 3D de l'usine",
  description: "Simulation pédagogique interactive d'une ligne de traitement du lait (réception, dépistage, pasteurisation, stockage, libération).",
};

export default function UsinePage() {
  return <UsineLoader />;
}
