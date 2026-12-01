import type { Metadata } from "next";
import IotLoader from "./_components/IotLoader";

export const metadata: Metadata = {
  title: "MilkScan AI — Capteurs IoT",
  description: "Réception, validation et traçabilité des messages IoT (ESP32 et simulation 3D), démarrages de production.",
};

export default function IotPage() {
  return <IotLoader />;
}
