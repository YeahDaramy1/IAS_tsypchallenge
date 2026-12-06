import type { Metadata } from "next";
import MilqLanding from "./_milq/MilqLanding";

export const metadata: Metadata = {
  title: "MilQ — Lait cru sous contrôle, de la citerne à la cuve",
  description:
    "MilQ (MilkScan AI) dépiste le lait cru à la réception, suit la pasteurisation, le stockage et la libération de chaque lot, avec un jumeau numérique 3D de la ligne.",
};

export default function Home() {
  return <MilqLanding />;
}
