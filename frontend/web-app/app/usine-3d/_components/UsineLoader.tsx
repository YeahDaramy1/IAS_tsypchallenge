"use client";

import dynamic from "next/dynamic";

const DigitalTwinApp = dynamic(() => import("./DigitalTwinApp"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-950 text-sm text-slate-300">
      Chargement du jumeau numérique 3D…
    </div>
  ),
});

export default function UsineLoader() {
  return <DigitalTwinApp />;
}
