"use client";

import dynamic from "next/dynamic";

const Dashboard = dynamic(() => import("./Dashboard"), {
  ssr: false,
  loading: () => <p className="py-24 text-center font-mono text-[11px] uppercase tracking-[0.2em] text-ink/55">Chargement du tableau de bord…</p>,
});

export default function DashboardLoader() {
  return <Dashboard />;
}
