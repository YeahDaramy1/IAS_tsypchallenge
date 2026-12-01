"use client";

import dynamic from "next/dynamic";

const Dashboard = dynamic(() => import("./Dashboard"), {
  ssr: false,
  loading: () => <p className="py-24 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">Chargement du tableau de bord…</p>,
});

export default function DashboardLoader() {
  return <Dashboard />;
}
