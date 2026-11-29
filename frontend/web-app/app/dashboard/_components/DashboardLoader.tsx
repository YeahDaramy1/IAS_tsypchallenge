"use client";

import dynamic from "next/dynamic";

const Dashboard = dynamic(() => import("./Dashboard"), {
  ssr: false,
  loading: () => <div className="fixed inset-0 flex items-center justify-center bg-slate-950 text-sm text-slate-300">Chargement du tableau de bord…</div>,
});

export default function DashboardLoader() {
  return <Dashboard />;
}
