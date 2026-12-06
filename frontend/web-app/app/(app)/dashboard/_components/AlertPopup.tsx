"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export interface AlertEvent {
  id: number;
  clock: string;
  text: string;
  equipmentId?: string;
}

const EQUIPMENT: Record<string, string> = {
  "E-301": "Échangeur à plaques (pasteurisateur)",
  "E-310": "Groupe eau chaude",
  "FDV-301": "Vanne de dérivation",
  "HT-301": "Chambreur",
};

/** Alarm pop-up for new alarms coming from the 3D twin. One at a time; the rest are counted. */
export function AlertPopup({ alerts, onDismiss, onDismissAll }: { alerts: AlertEvent[]; onDismiss: (id: number) => void; onDismissAll: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  const a = alerts[0];
  useEffect(() => {
    if (a) ok.current?.focus();
  }, [a]);
  if (!a) return null;
  const rest = alerts.length - 1;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <div role="alertdialog" aria-modal="true" aria-labelledby="alert-title" aria-describedby="alert-text" className="w-full max-w-xl overflow-hidden rounded-md border-2 border-[#b42318] bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 bg-[#b42318] px-5 py-3 text-white">
          <h2 id="alert-title" className="text-[20px] font-bold">
            Alerte{a.equipmentId ? ` · ${a.equipmentId}` : ""}
          </h2>
          <span className="font-mono text-[15px]">{a.clock}</span>
        </div>
        <div className="space-y-3 px-5 py-5">
          {a.equipmentId && EQUIPMENT[a.equipmentId] ? <p className="text-[16px] font-semibold text-[#1c1f23]">{EQUIPMENT[a.equipmentId]}</p> : null}
          <p id="alert-text" className="text-[17px] leading-relaxed text-[#1c1f23]">
            {a.text}
          </p>
          <p className="text-[14px] text-[#5d636b]">Données simulées du jumeau numérique 3D.</p>
          {rest > 0 ? <p className="text-[15px] font-semibold text-[#b42318]">+ {rest} autre{rest > 1 ? "s" : ""} alerte{rest > 1 ? "s" : ""} en attente</p> : null}
        </div>
        <div className="flex flex-wrap justify-end gap-3 border-t border-[#c9cdd2] bg-[#f2f3f4] px-5 py-4">
          {rest > 0 ? (
            <button type="button" onClick={onDismissAll} className="min-h-12 rounded-md border-2 border-[#9aa0a6] bg-white px-4 text-[16px] font-medium text-[#1c1f23] hover:bg-[#eceef0]">
              Tout acquitter
            </button>
          ) : null}
          <Link href="/usine-3d" className="inline-flex min-h-12 items-center rounded-md border-2 border-[#9aa0a6] bg-white px-4 text-[16px] font-medium text-[#1c1f23] hover:bg-[#eceef0]">
            Voir dans l&apos;usine 3D
          </Link>
          <button ref={ok} type="button" onClick={() => onDismiss(a.id)} className="min-h-12 rounded-md border-2 border-[#b42318] bg-[#b42318] px-5 text-[16px] font-semibold text-white hover:bg-[#931c13]">
            J&apos;ai compris
          </button>
        </div>
      </div>
    </div>
  );
}
