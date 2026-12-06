"use client";

import { useEffect, useState } from "react";
import { PageTitle } from "./SectionHero";
import { Panel } from "./ui";

// Événements envoyés par le jumeau numérique 3D (données simulées), même format que backend/api/src/twin/twin.types.ts
interface TwinEvent {
  id: number;
  t: number;
  clock: string;
  level: "info" | "ok" | "warn" | "alarm";
  text: string;
  equipmentId?: string;
}

const API = `${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "")}/api/v1/twin`;

export default function TwinEvents() {
  const [events, setEvents] = useState<TwinEvent[]>([]);
  const [api, setApi] = useState<"connexion…" | "connecté" | "injoignable">("connexion…");

  useEffect(() => {
    let stop = false;
    let session: string | null = null;
    fetch(`${API}/events?limit=200`)
      .then((r) => r.json())
      .then((ev: TwinEvent[]) => {
        if (stop) return;
        setEvents(ev);
        setApi("connecté");
      })
      .catch(() => !stop && setApi("injoignable"));
    const es = new EventSource(`${API}/stream`);
    es.onopen = () => setApi("connecté");
    es.onerror = () => setApi("injoignable");
    es.addEventListener("snapshot", (m) => {
      const id = (JSON.parse((m as MessageEvent).data) as { sessionId: string }).sessionId;
      if (session && session !== id) setEvents([]);
      session = id;
    });
    es.addEventListener("events", (m) => {
      const ev = JSON.parse((m as MessageEvent).data) as TwinEvent[];
      setEvents((e) => [...e, ...ev].slice(-300));
    });
    es.addEventListener("reset", () => setEvents([]));
    return () => {
      stop = true;
      es.close();
    };
  }, []);

  return (
    <div className="space-y-6">
      <PageTitle>Événements reçus</PageTitle>
      {api === "injoignable" && (
        <p className="border-l-2 border-[#c4373d] bg-[#ffffff] px-4 py-3 text-[13px] text-[#b3262c]">
          API injoignable : les événements du jumeau numérique ne peuvent pas être chargés.
        </p>
      )}
      <Panel title="Événements reçus" meta={events.length} flush>
        <div className="max-h-[70vh] overflow-y-auto px-4 py-1 font-mono text-[11.5px]">
          {events.length === 0 && (
            <p className="py-3 text-ink/55">Aucun événement reçu. Lancez la simulation dans le jumeau numérique 3D.</p>
          )}
          {[...events].reverse().map((e) => (
            <div key={e.id} className="app-enter flex gap-3 border-t border-ink/[0.07] py-1.5 first:border-t-0">
              <span className="shrink-0 tabular-nums text-ink/55">{e.clock}</span>
              <span
                className={`flex-1 ${e.level === "alarm" ? "text-[#b3262c]" : e.level === "info" ? "text-ink/68" : "text-ink/90"}`}
              >
                {e.text}
              </span>
              {e.equipmentId && <span className="shrink-0 text-ink/55">{e.equipmentId}</span>}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
