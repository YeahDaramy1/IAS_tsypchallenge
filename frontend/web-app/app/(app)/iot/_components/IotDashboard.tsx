"use client";

import { useEffect, useState } from "react";
import { AppReveal } from "@/components/app/Reveal";
import { SectionHero } from "@/components/app/SectionHero";
import { Dot, Label, Panel, QUALITY_TONE, SourceTag, Status, fmtTime, type Tone } from "@/components/app/ui";
import { API_V1 } from "@/lib/platform-api";

/* Shapes of GET /api/v1/ingest/overview (backend/api/src/platform). */
type Outcome = "delivered" | "duplicate" | "invalid";
type StartStatus = "pending" | "delivered" | "received" | "started" | "failed";
interface FeedItem {
  at: string;
  source: string;
  type: string;
  assetTag: string | null;
  outcome: Outcome;
  deviceId: string;
  seq: number | null;
  status: string;
  reasons: string[];
  samePayload?: boolean;
  production?: { startEventId: string; status: StartStatus; created: boolean };
  noStart?: string;
}
interface Sample {
  sampleId: string;
  source: string;
  deviceId: string;
  assetTag: string;
  eventTime: string;
  status: string;
  readings: { quantity: string; value: number | null; unit: string; status?: string }[];
  evaluations: { decision: "favorable" | "unfavorable"; route: string; model: string; score: number | null }[];
}
interface Start {
  startEventId: string;
  sampleId: string;
  evaluationId: string;
  source: string;
  status: StartStatus;
  createdAt: string;
  deliveredAt: string | null;
  receivedAt: string | null;
  startedAt: string | null;
  simSessionId: string | null;
  lotId: string | null;
  detail: string | null;
  deliveries: number;
}
interface Overview {
  storage: "postgres" | "memory";
  simulationOnline: boolean;
  devices: { deviceId: string; source: string; lastSeen: string | null }[];
  totals: Record<Outcome, number>;
  counts: Record<string, number>;
  feed: FeedItem[];
  samples: Sample[];
  starts: Start[];
}

function useOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [api, setApi] = useState<"connexion…" | "connecté" | "injoignable">("connexion…");
  const [fetchedAt, setFetchedAt] = useState(0);
  useEffect(() => {
    let stop = false;
    let busy = false;
    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const d = (await (await fetch(`${API_V1}/ingest/overview`, { cache: "no-store" })).json()) as Overview;
        if (!stop) {
          setData(d);
          setApi("connecté");
          setFetchedAt(Date.now());
        }
      } catch {
        if (!stop) setApi("injoignable");
      } finally {
        busy = false;
      }
    };
    void load();
    const es = new EventSource(`${API_V1}/ingest/stream`);
    es.addEventListener("change", () => void load());
    const h = window.setInterval(load, 5000);
    return () => {
      stop = true;
      es.close();
      window.clearInterval(h);
    };
  }, []);
  return { data, api, fetchedAt };
}

const OUTCOME: Record<Outcome, { label: string; code: number; t: Tone; cls: string }> = {
  delivered: { label: "Livré", code: 201, t: "ok", cls: "text-white" },
  duplicate: { label: "Doublon (livré)", code: 409, t: "warn", cls: "text-white/60" },
  invalid: { label: "Invalide (conservé)", code: 422, t: "alarm", cls: "text-[#ff6b78]" },
};
const TYPE_LABEL: Record<string, string> = { measurement: "Mesure", evaluation: "Évaluation", simulation_status: "Statut simulation", tag_value: "Tag DMZ" };
const STEPS = ["Authentification", "Validation", "(device_id, seq) déjà reçu ?", "Magasin d'événements", "Traitement métier", "Réponse à la source"];

function Pipeline({ totals, last }: { totals: Record<Outcome, number>; last: FeedItem | undefined }) {
  const reach = !last ? -1 : last.outcome === "invalid" ? 1 : last.outcome === "duplicate" ? 2 : 5;
  return (
    <div className="border border-white/[0.08] bg-[#0b0b0d]">
      <div key={last?.at ?? "none"} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {STEPS.map((s, i) => {
          const lit = i <= reach;
          const stop = last && i === reach && last.outcome !== "delivered";
          return (
            <div key={s} className={`app-rise relative border-b border-r border-white/[0.06] px-4 py-4 ${lit ? "bg-[#2b3bff]/[0.07]" : ""}`} style={{ ["--i" as string]: i }}>
              <div className="font-mono text-[10px] text-[#7f8cff]">{String(i + 1).padStart(2, "0")}</div>
              <div className={`mt-2 text-[13px] ${lit ? "text-white" : "text-white/45"}`}>{s}</div>
              {stop && <div className={`mt-1 font-mono text-[9.5px] uppercase tracking-[0.12em] ${OUTCOME[last.outcome].cls}`}>{OUTCOME[last.outcome].code}</div>}
              {lit && <span aria-hidden className={`absolute inset-x-0 top-0 h-px ${stop && last.outcome === "invalid" ? "bg-[#ff4d5e]" : "bg-[#2b3bff]"}`} />}
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-3 border-t border-white/[0.08]">
        {(Object.keys(OUTCOME) as Outcome[]).map((k) => (
          <div key={k} className="flex items-center justify-between gap-3 border-r border-white/[0.06] px-4 py-3 last:border-r-0">
            <span className="inline-flex items-center gap-2">
              <Dot t={OUTCOME[k].t} />
              <Label>
                {OUTCOME[k].code} · {OUTCOME[k].label}
              </Label>
            </span>
            <span key={totals[k]} className="app-flash px-1 text-[20px] font-light tabular-nums">
              {totals[k]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const LIFECYCLE: { key: StartStatus; label: string; at: (s: Start) => string | null }[] = [
  { key: "pending", label: "Créé", at: (s) => s.createdAt },
  { key: "delivered", label: "Envoyé", at: (s) => s.deliveredAt },
  { key: "received", label: "Reçu", at: (s) => s.receivedAt },
  { key: "started", label: "Démarré", at: (s) => s.startedAt },
];
const ORDER: Record<StartStatus, number> = { pending: 0, delivered: 1, received: 2, started: 3, failed: 2 };

function StartRow({ s }: { s: Start }) {
  const failed = s.status === "failed";
  return (
    <div className="border-t border-white/[0.06] px-4 py-4 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[12.5px] text-white">{s.startEventId}</span>
        <SourceTag source={s.source} />
        {s.lotId && <span className="ml-auto font-mono text-[11px] text-[#9aa4ff]">→ {s.lotId}</span>}
      </div>
      <div className="mt-3 grid grid-cols-4 gap-px">
        {LIFECYCLE.map((step, i) => {
          const isFail = failed && i === 3;
          const done = i <= ORDER[s.status] && !isFail;
          return (
            <div key={step.key}>
              <div className={`h-[3px] transition-colors duration-700 ${isFail ? "bg-[#ff4d5e]" : done ? "bg-[#2b3bff]" : "bg-white/[0.08]"}`} />
              <div className={`mt-2 font-mono text-[9.5px] uppercase tracking-[0.12em] ${isFail ? "text-[#ff6b78]" : done ? "text-white/80" : "text-white/30"}`}>{isFail ? "Échec" : step.label}</div>
              <div className="font-mono text-[10.5px] tabular-nums text-white/40">{isFail ? "" : fmtTime(step.at(s))}</div>
            </div>
          );
        })}
      </div>
      {s.detail && <p className={`mt-3 text-[12px] ${failed ? "text-[#ff6b78]" : "text-white/50"}`}>{s.detail}</p>}
    </div>
  );
}

export default function IotDashboard() {
  const { data, api, fetchedAt } = useOverview();
  const fresh = (seen: string | null) => !!seen && fetchedAt - Date.parse(seen) < 60_000;
  const by = (src: string) => data?.devices.filter((d) => d.source === src).some((d) => fresh(d.lastSeen)) ?? false;

  return (
    <div className="space-y-8 text-white">
      <SectionHero
        image="/landing/capteur.jpg"
        eyebrow={
          <span className="inline-flex items-center gap-2">
            <Dot t={api === "connecté" ? "ok" : api === "injoignable" ? "alarm" : "default"} ping={api === "connecté"} />
            Ingestion · trois sources, une API authentifiée
          </span>
        }
        title="Du capteur au démarrage de la ligne"
      >
        <p>
          ESP32 (IoT physique), simulation 3D et tags industriels de la DMZ passent par la même API : authentification obligatoire, validation, idempotence sur
          (device_id, seq), heure de l&apos;événement et heure d&apos;arrivée enregistrées.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Status t={api === "connecté" ? "ok" : api === "injoignable" ? "alarm" : "warn"} ping={api === "connecté"}>API · {api}</Status>
          <Status t={by("physical_iot") ? "ok" : "default"} ping={by("physical_iot")}>IoT physique</Status>
          <Status t={data?.simulationOnline ? "ok" : "warn"} ping={data?.simulationOnline}>Simulation 3D · {data?.simulationOnline ? "à l'écoute" : "non connectée"}</Status>
          <Status t={by("dmz_tag") ? "ok" : "default"} ping={by("dmz_tag")}>DMZ usine</Status>
          <Status t={data?.storage === "postgres" ? "ok" : "warn"}>Stockage · {data?.storage === "postgres" ? "PostgreSQL" : "mémoire"}</Status>
        </div>
      </SectionHero>

      {!data ? (
        <p className="py-16 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">
          {api === "injoignable" ? "API injoignable — démarrer backend/api (port 3001)" : "Connexion à l'API…"}
        </p>
      ) : (
        <>
          <AppReveal>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <Label>Chaîne d&apos;ingestion · dernier enregistrement</Label>
              <span className="text-[12px] text-white/40">
                {data.feed[0] ? `${TYPE_LABEL[data.feed[0].type] ?? data.feed[0].type} · ${data.feed[0].deviceId} · seq ${data.feed[0].seq ?? "?"} · ${fmtTime(data.feed[0].at)}` : "en attente"}
              </span>
            </div>
            <Pipeline totals={data.totals} last={data.feed[0]} />
          </AppReveal>

          <div className="grid gap-6 xl:grid-cols-12">
            <Panel title="production_start" meta={`${data.starts.length} · un par échantillon`} className="xl:col-span-7" flush>
              {data.starts.length ? data.starts.map((s) => <StartRow key={`${s.startEventId}-${s.status}`} s={s} />) : <p className="px-4 py-10 text-center text-[13px] text-white/40">Aucune évaluation favorable validée.</p>}
            </Panel>

            <Panel title="Sources enregistrées" meta={data.devices.length} className="xl:col-span-5" delay={120} flush>
              {data.devices.map((d) => (
                <div key={d.deviceId} className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3 first:border-t-0">
                  <span className="inline-flex items-center gap-2.5">
                    <Dot t={fresh(d.lastSeen) ? "ok" : "default"} ping={fresh(d.lastSeen)} />
                    <span className="font-mono text-[12.5px] text-white">{d.deviceId}</span>
                    <SourceTag source={d.source} />
                  </span>
                  <span className="font-mono text-[10.5px] tabular-nums text-white/40">{d.lastSeen ? `vu ${fmtTime(d.lastSeen)}` : "jamais vu"}</span>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-px border-t border-white/[0.08] bg-white/[0.06]">
                {Object.entries(data.counts).sort().map(([k, n]) => {
                  const [src, st] = k.split(":");
                  return (
                    <div key={k} className="flex items-center justify-between gap-2 bg-[#0b0b0d] px-4 py-2.5">
                      <span className="inline-flex items-center gap-2">
                        <Dot t={QUALITY_TONE[st] ?? "default"} />
                        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/55">{st}</span>
                        <SourceTag source={src} />
                      </span>
                      <span className="tabular-nums text-white/80">{n}</span>
                    </div>
                  );
                })}
              </div>
            </Panel>

            <Panel title="Flux d'ingestion" meta={`${data.feed.length} derniers`} className="xl:col-span-7" flush>
              <div className="max-h-[440px] overflow-y-auto">
                {data.feed.length ? (
                  data.feed.map((f) => (
                    <div key={`${f.at}-${f.deviceId}-${f.seq}`} className="app-enter border-t border-white/[0.06] px-4 py-2.5 first:border-t-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                        <span className="font-mono tabular-nums text-white/35">{fmtTime(f.at)}</span>
                        <span className={`inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] ${OUTCOME[f.outcome].cls}`}>
                          <Dot t={OUTCOME[f.outcome].t} />
                          {OUTCOME[f.outcome].code}
                        </span>
                        <SourceTag source={f.source} />
                        <span className="text-white/75">{TYPE_LABEL[f.type] ?? f.type}</span>
                        <span className="font-mono text-white/45">{f.assetTag ?? "—"}</span>
                        <span className={`font-mono text-[10px] uppercase tracking-[0.1em] ${QUALITY_TONE[f.status] === "alarm" ? "text-[#ff6b78]" : QUALITY_TONE[f.status] === "warn" ? "text-white/65" : "text-white/40"}`}>{f.status}</span>
                        <span className="ml-auto font-mono text-white/35">
                          {f.deviceId} · seq {f.seq ?? "?"}
                        </span>
                      </div>
                      {f.production && (
                        <p className="mt-1 font-mono text-[11px] text-[#9aa4ff]">
                          → {f.production.startEventId} · {f.production.status}
                          {f.production.created ? " · créé" : ""}
                        </p>
                      )}
                      {f.reasons.length || f.noStart ? (
                        <ul className={`mt-1 space-y-0.5 text-[11.5px] ${f.outcome === "invalid" ? "text-[#ff6b78]/90" : "text-white/45"}`}>
                          {f.reasons.slice(0, 4).map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                          {f.noStart && <li>{f.noStart}</li>}
                        </ul>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <p className="px-4 py-10 text-center text-[13px] text-white/40">Aucun enregistrement depuis le démarrage de l&apos;API.</p>
                )}
              </div>
            </Panel>

            <Panel title="Échantillons" meta={data.samples.length} className="xl:col-span-5" delay={120} flush>
              {data.samples.length ? (
                data.samples.map((s) => {
                  const ev = s.evaluations[s.evaluations.length - 1];
                  return (
                    <div key={s.sampleId} className="border-t border-white/[0.06] px-4 py-3 first:border-t-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12.5px] text-white">{s.sampleId}</span>
                        <SourceTag source={s.source} />
                        <span className={`ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] ${QUALITY_TONE[s.status] === "ok" ? "text-white/60" : "text-[#ff6b78]"}`}>
                          <Dot t={QUALITY_TONE[s.status] ?? "default"} />
                          {s.status}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-3">
                        {(["ph", "conductivity", "temperature"] as const).map((q) => {
                          const r = s.readings.find((x) => x.quantity === q);
                          return (
                            <div key={q}>
                              <Label>{q === "ph" ? "pH" : q === "conductivity" ? "EC25" : "T°"}</Label>
                              <div className={`mt-1 text-[16px] font-light tabular-nums ${r?.status && r.status !== "valid" ? "text-[#ff6b78]" : ""}`}>
                                {r?.value != null ? r.value.toFixed(q === "temperature" ? 1 : 2) : "—"} <span className="text-[11px] text-white/35">{r?.unit ?? ""}</span>
                              </div>
                              {r?.status && r.status !== "valid" && <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#ff6b78]/80">{r.status}</div>}
                            </div>
                          );
                        })}
                      </div>
                      <p className="mt-2 font-mono text-[10.5px] text-white/40">
                        {ev ? `${ev.decision} · ${ev.route} · ${ev.model}` : "sans évaluation"} · {s.assetTag} · {fmtTime(s.eventTime)}
                      </p>
                    </div>
                  );
                })
              ) : (
                <p className="px-4 py-10 text-center text-[13px] text-white/40">Aucun échantillon mesuré.</p>
              )}
            </Panel>
          </div>

          <p className="border-t border-white/[0.08] pt-5 text-[12px] leading-relaxed text-white/40">
            L&apos;ESP32 évalue et route le camion localement ; la plateforme enregistre l&apos;évaluation et n&apos;émet production_start qu&apos;après un événement
            favorable validé et non dupliqué d&apos;un échantillon « valid ». Règle de démonstration, pas un modèle validé ; les mesures physico-chimiques
            n&apos;établissent pas la sécurité microbiologique du lait.
          </p>
        </>
      )}
    </div>
  );
}
