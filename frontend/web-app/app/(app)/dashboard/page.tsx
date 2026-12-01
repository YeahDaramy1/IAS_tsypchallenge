import type { Metadata } from "next";
import DashboardLoader from "./_components/DashboardLoader";

export const metadata: Metadata = {
  title: "MilkScan AI — Tableau de bord usine",
  description: "Supervision temps réel des données envoyées par le jumeau numérique (capteurs, vannes, pompes, cuves, lots, événements).",
};

export default function DashboardPage() {
  return <DashboardLoader />;
}
