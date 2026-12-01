"use client";

import dynamic from "next/dynamic";

const IotDashboard = dynamic(() => import("./IotDashboard"), {
  ssr: false,
  loading: () => <p className="py-24 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">Chargement…</p>,
});

export default function IotLoader() {
  return <IotDashboard />;
}
