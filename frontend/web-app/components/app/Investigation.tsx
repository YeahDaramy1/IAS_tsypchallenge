"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AppReveal } from "./Reveal";
import { SectionHero } from "./SectionHero";
import { Dot, Label, Panel, SOURCE_LABEL, SourceTag, buttonCls, fmtDateTime, fmtTime, inputCls } from "./ui";
import { apiPost, loadAssets, type Asset } from "@/lib/platform-api";

interface Candidate {
  rank: number;
  score: number;
  at: string;
  source: string;
  assetTag: string;
  relation: string;
  kind: string;
  title: string;
  evidence: string[];
}
interface Result {
  incident: { assetTag: string; assetName?: string; incidentAt: string; windowHours: number; description: string | null; from: string; to: string };
  relatedAssets: { tag: string; relation: string }[];
  candidates: Candidate[];
  timeline: Candidate[];
  method: string;
  missing: string[];
}

const RELATION: Record<string, string> = {
  same_asset: "même équipement", upstream: "amont", downstream: "aval", cip_circuit: "circuit NEP", control: "commande", two_hops: "2 étapes", unrelated: "—",
};
const SOURCES = ["physical_iot", "simulation_3d", "dmz_tag", "manual"];
const localNow = () => {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};

/** Horizontal timeline of the window: candidates as markers, the incident as a red rule on the right. */
function Timeline({ r, hover, setHover }: { r: Result; hover: number | null; setHover: (n: number | null) => void }) {
  const from = Date.parse(r.incident.from);
  const inc = Date.parse(r.incident.incidentAt);
  const to = Date.parse(r.incident.to);
  const x = (t: string) => ((Date.parse(t) - from) / (to - from)) * 100;
  const rows = SOURCES.filter((s) => r.timeline.some((c) => c.source === s));
  return (
    <div className="border border-white/[0.08] bg-[#0b0b0d] px-4 pb-4 pt-5">
      <div className="relative">
        {rows.map((src) => (
          <div key={src} className="relative flex h-9 items-center border-b border-white/[0.05]">
            <span className="w-28 shrink-0 font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/40">{SOURCE_LABEL[src]}</span>
            <div className="relative h-full flex-1">
              {r.timeline
                .filter((c) => c.source === src)
                .map((c) => {
                  const top = c.rank <= 5;
                  return (
                    <button
                      key={`${c.rank}-${c.at}`}
                      type="button"
                      onMouseEnter={() => setHover(c.rank)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(c.rank)}
                      onBlur={() => setHover(null)}
                      title={`#${c.rank} · ${fmtTime(c.at)} · ${c.title}`}
                      className="app-rise absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                      style={{ left: `${x(c.at)}%`, ["--i" as string]: Math.min(c.rank, 12) }}
                    >
                      <span
                        className={`block transition-transform duration-200 ${hover === c.rank ? "scale-150" : ""} ${
                          c.relation === "same_asset" ? "size-[9px] bg-[#2b3bff]" : "size-[7px] border border-[#7f8cff] bg-black"
                        } ${top ? "ring-1 ring-white/50 ring-offset-2 ring-offset-black" : ""}`}
                      />
                      {top && <span className="absolute left-1/2 top-3 -translate-x-1/2 font-mono text-[9px] text-white/70">{c.rank}</span>}
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-28 right-0">
          <div className="absolute inset-y-0 w-px bg-[#ff4d5e]" style={{ left: `${((inc - from) / (to - from)) * 100}%` }} />
        </div>
      </div>
      <div className="ml-28 mt-2 flex justify-between font-mono text-[10px] tabular-nums text-white/35">
        <span>{fmtDateTime(r.incident.from)}</span>
        <span className="text-[#ff6b78]">incident {fmtTime(r.incident.incidentAt)}</span>
      </div>
    </div>
  );
}

export default function Investigation() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetTag, setAssetTag] = useState("HT-301");
  const [when, setWhen] = useState(localNow);
  const [windowHours, setWindowHours] = useState(24);
  const [description, setDescription] = useState("");
  const [sources, setSources] = useState<string[]>(SOURCES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(1);

  useEffect(() => {
    loadAssets().then(setAssets).catch(() => setError("API injoignable : registre des équipements indisponible"));
  }, []);

  const run = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setRes(await apiPost<Result>("/investigations", { assetTag, incidentAt: new Date(when).toISOString(), windowHours, description: description || undefined, sources }));
      setOpen(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'investigation");
    } finally {
      setBusy(false);
    }
  };

  const best = res?.candidates[0];
  const bySource = useMemo(() => {
    const m: Record<string, number> = {};
    res?.candidates.forEach((c) => (m[c.source] = (m[c.source] ?? 0) + 1));
    return m;
  }, [res]);

  return (
    <div className="space-y-8 text-white">
      <SectionHero image="/landing/capteur.jpg" eyebrow="Investigation · incident" title="Qu'est-ce qui a pu causer l'incident ?">
        <p>Choisissez l&apos;équipement et l&apos;heure de l&apos;incident : les événements des équipements liés (flux produit, NEP, commande) sont classés, avec leurs preuves.</p>
      </SectionHero>

      <AppReveal>
        <form onSubmit={run} className="grid gap-4 border border-white/[0.08] bg-[#0b0b0d] p-4 md:grid-cols-12">
          <label className="md:col-span-4">
            <Label className="mb-2">Équipement</Label>
            <select value={assetTag} onChange={(e) => setAssetTag(e.target.value)} className={inputCls}>
              {assets.map((a) => (
                <option key={a.tag} value={a.tag}>
                  {a.tag} — {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className="md:col-span-3">
            <Label className="mb-2">Heure de l&apos;incident</Label>
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={inputCls} />
          </label>
          <label className="md:col-span-2">
            <Label className="mb-2">Fenêtre</Label>
            <select value={windowHours} onChange={(e) => setWindowHours(Number(e.target.value))} className={inputCls}>
              {[1, 6, 24, 72, 168].map((h) => (
                <option key={h} value={h}>
                  {h < 24 ? `${h} h` : `${h / 24} j`}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end md:col-span-3">
            <button type="submit" disabled={busy} className={`${buttonCls} w-full`}>
              {busy ? "Analyse…" : "Classer les événements →"}
            </button>
          </div>
          <label className="md:col-span-7">
            <Label className="mb-2">Description (facultatif)</Label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="ex. température de chambrage instable" className={inputCls} maxLength={300} />
          </label>
          <fieldset className="md:col-span-5">
            <Label className="mb-2">Sources</Label>
            <div className="flex flex-wrap gap-2">
              {SOURCES.map((s) => {
                const on = sources.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSources(on ? sources.filter((x) => x !== s) : [...sources, s])}
                    className={`border px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition ${on ? "border-[#2b3bff] bg-[#2b3bff]/10 text-white" : "border-white/10 text-white/40"}`}
                  >
                    {SOURCE_LABEL[s]}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </form>
      </AppReveal>

      {error && <p className="border-l-2 border-[#ff4d5e] bg-[#0b0b0d] px-4 py-3 text-[13px] text-[#ff6b78]">{error}</p>}

      {res && (
        <div key={res.incident.incidentAt + res.incident.assetTag} className="app-enter space-y-6">
          <div className="grid grid-cols-2 gap-px border border-white/[0.08] bg-white/[0.08] md:grid-cols-4">
            {[
              ["Équipement", `${res.incident.assetTag}`, res.incident.assetName ?? ""],
              ["Candidats", String(res.candidates.length), Object.entries(bySource).map(([k, v]) => `${v} ${SOURCE_LABEL[k] ?? k}`).join(" · ") || "aucun"],
              ["Meilleur score", best ? best.score.toFixed(2) : "—", best ? `${best.assetTag} · ${RELATION[best.relation]}` : ""],
              ["Équipements liés", String(res.relatedAssets.length), res.relatedAssets.map((a) => a.tag).join(", ")],
            ].map(([l, v, sub], i) => (
              <div key={l} className="app-rise bg-[#0b0b0d] px-4 py-4" style={{ ["--i" as string]: i }}>
                <Label>{l}</Label>
                <div className="mt-3 text-[22px] font-light tabular-nums">{v}</div>
                <div className="mt-1 truncate text-[12px] text-white/45" title={sub}>
                  {sub}
                </div>
              </div>
            ))}
          </div>

          {res.timeline.length > 0 && (
            <AppReveal>
              <Label className="mb-3">Chronologie de la fenêtre · survoler un repère</Label>
              <Timeline r={res} hover={hover} setHover={setHover} />
            </AppReveal>
          )}

          <Panel title="Événements candidats classés" meta={res.method} flush>
            {res.candidates.length ? (
              res.candidates.map((c) => (
                <div
                  key={`${c.rank}-${c.at}`}
                  onMouseEnter={() => setHover(c.rank)}
                  onMouseLeave={() => setHover(null)}
                  className={`border-t border-white/[0.06] transition-colors first:border-t-0 ${hover === c.rank ? "bg-white/[0.03]" : ""}`}
                >
                  <button type="button" onClick={() => setOpen(open === c.rank ? null : c.rank)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left">
                    <span className="w-6 font-mono text-[12px] text-[#7f8cff]">{String(c.rank).padStart(2, "0")}</span>
                    <span className="w-24">
                      <span className="block h-[3px] bg-white/[0.08]">
                        <span className="block h-full bg-[#2b3bff] transition-[width] duration-700" style={{ width: `${c.score * 100}%` }} />
                      </span>
                      <span className="mt-1 block font-mono text-[10px] tabular-nums text-white/50">{c.score.toFixed(3)}</span>
                    </span>
                    <span className="font-mono text-[11.5px] tabular-nums text-white/45">{fmtDateTime(c.at)}</span>
                    <SourceTag source={c.source} />
                    <span className="font-mono text-[12px] text-white">{c.assetTag}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/40">{RELATION[c.relation]}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-white/80">{c.title}</span>
                  </button>
                  {open === c.rank && (
                    <ul className="app-enter space-y-1 border-t border-white/[0.05] bg-black/30 px-4 py-3 pl-14 text-[12px] text-white/60">
                      {c.evidence.map((ev) => (
                        <li key={ev} className="flex gap-2">
                          <Dot t="default" />
                          <span>{ev}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            ) : (
              <p className="px-4 py-10 text-center text-[13px] text-white/40">Aucun événement candidat dans la fenêtre.</p>
            )}
          </Panel>

          {res.missing.length > 0 && (
            <ul className="space-y-1 border-l-2 border-white/20 pl-4 text-[12.5px] text-white/50">
              {res.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          <p className="text-[12px] text-white/35">
            Le classement aide à prioriser les vérifications ; il n&apos;établit pas la cause de l&apos;incident.
          </p>
        </div>
      )}
    </div>
  );
}
