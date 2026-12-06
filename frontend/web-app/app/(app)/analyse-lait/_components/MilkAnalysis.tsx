"use client";

import { PageTitle } from "@/components/app/SectionHero";
import { LiveProvenance } from "@/components/app/LiveProvenance";
import { MilkChart } from "@/components/milk/MilkCharts";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { age, useEsp32Live, type EspPoint } from "@/lib/esp32";
import { MILK_RULE, STATUS_HINT, STATUS_LABEL, indicatorStatus, type IndicatorStatus } from "@/lib/milkRule";

const GREEN = "#1e7b34";
const RED = "#b42318";
const fr = (v: number, d = 2) => v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
const clock = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function Panel({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border border-ink/[0.11] bg-[#ffffff]">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink/[0.11] px-5 py-3">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Measure({ label, v, unit, digits, status, range, hint }: {
  label: string; v: number | null | undefined; unit: string; digits: number;
  status?: IndicatorStatus; range?: { min: number; max: number }; hint?: string;
}) {
  const ok = status === "normal";
  return (
    <div className="bg-[#ffffff] p-5">
      <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/55">{label}</div>
      <div className="mt-2 text-[34px] font-semibold leading-none tabular-nums text-ink">
        {v === null || v === undefined ? "—" : v.toFixed(digits)}
        {unit ? <span className="ml-1.5 text-[16px] font-normal text-ink/55">{unit}</span> : null}
      </div>
      {status && range ? (
        <>
          <p className="mt-3 flex items-center gap-2 text-[14px] font-semibold" style={{ color: ok ? GREEN : RED }}>
            <span className="size-2.5 rounded-full" style={{ background: ok ? GREEN : RED }} aria-hidden />
            {STATUS_LABEL[status]}
          </p>
          <p className="mt-1 text-[13px] text-ink/68">
            Plage normale : {fr(range.min)} – {fr(range.max)} {unit}
          </p>
          {hint && !ok ? <p className="mt-1 text-[13px] text-ink/80">{hint}</p> : null}
        </>
      ) : (
        <p className="mt-3 text-[13px] text-ink/68">Sert à ramener la conductivité à 25 °C ; pas de seuil.</p>
      )}
    </div>
  );
}

function stats(history: EspPoint[], key: "ph" | "ec") {
  const v = history.map((p) => p[key]).filter((x): x is number => x !== null);
  if (!v.length) return null;
  return { min: Math.min(...v), max: Math.max(...v), mean: v.reduce((a, b) => a + b, 0) / v.length };
}

function downloadCsv(history: EspPoint[]) {
  const rows = [
    "heure;ph;conductivite_mS_cm;temperature_C;resultat",
    ...history.map((p) =>
      [new Date(p.t).toISOString(), p.ph ?? "", p.ec ?? "", p.temp ?? "", p.ok === null ? "" : p.ok ? "normal" : "anormal"].join(";"),
    ),
  ];
  const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `analyse-lait-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function MilkAnalysis() {
  const { roleLabel } = useCurrentRole();
  const live = useEsp32Live();
  const { data, error, history } = live;
  const r = data?.reading;
  const fresh = !!data && !data.stale && !!r;
  const verdict = r?.milk_ok ?? null;
  const phSt = indicatorStatus(r?.ph, MILK_RULE.ph);
  const ecSt = indicatorStatus(r?.conductivity_mS_cm, MILK_RULE.ec);

  const judged = history.filter((p) => p.ok !== null);
  const normalShare = judged.length ? Math.round((100 * judged.filter((p) => p.ok).length) / judged.length) : null;
  const phStats = stats(history, "ph");
  const ecStats = stats(history, "ec");
  const recent = history.slice(-10).reverse();

  const bannerColor = !fresh || verdict === null ? "rgba(23,37,54,0.55)" : verdict ? GREEN : RED;
  const status = error
    ? "Application injoignable"
    : !data
      ? "Connexion à l’ESP32…"
      : fresh
        ? `ESP32 en direct · mesure ${age(data.fetchedAt)}${r?.sample !== null && r?.sample !== undefined ? ` · échantillon n° ${r.sample}` : ""}`
        : `ESP32 sans réponse · dernière mesure ${age(data.fetchedAt)}`;

  return (
    <div className="space-y-6">
      <PageTitle>Analyse du lait</PageTitle>

      {/* 1. Verdict */}
      <section className="border-2 bg-[#ffffff] px-6 py-6" style={{ borderColor: bannerColor }} aria-live="polite">
        <p className="flex items-center gap-2 text-[13px] text-ink/68">
          <span className={`size-2.5 rounded-full ${fresh ? "bg-[#1e7b34]" : "bg-ink/25"}`} aria-hidden />
          {status}
        </p>
        <p className="mt-3 text-[40px] font-bold leading-none tracking-tight sm:text-[52px]" style={{ color: bannerColor }}>
          {!r ? "En attente…" : verdict === null ? "Contrôle non disponible" : verdict ? "LAIT NORMAL" : "LAIT ANORMAL"}
        </p>
        <p className="mt-3 text-[15px] text-ink/80">
          {!r
            ? data?.errors.esp32 ?? "La première mesure arrive."
            : verdict === null
              ? "Cet ESP32 n’envoie pas le contrôle du lait : téléversez le sketch « contrôle du lait »."
              : verdict
                ? "pH et conductivité sont dans les plages normales."
                : `Motif : ${r.reason ?? "valeur hors plage"}.`}
          {!fresh && r ? " Valeurs non mises à jour." : ""}
        </p>
        {data?.errors.esp32 && r ? <p className="mt-2 text-[13px] text-[#b42318]">{data.errors.esp32}</p> : null}
      </section>

      {/* 2. Current values */}
      <Panel title="Mesures actuelles">
        <div className={`grid gap-px bg-ink/[0.064] md:grid-cols-3 ${fresh ? "" : "opacity-60"}`}>
          <Measure label="pH" v={r?.ph} unit="" digits={2} status={phSt} range={MILK_RULE.ph} hint={r ? STATUS_HINT.ph[phSt] : undefined} />
          <Measure label="Conductivité à 25 °C" v={r?.conductivity_mS_cm} unit="mS/cm" digits={2} status={ecSt} range={MILK_RULE.ec} hint={r ? STATUS_HINT.ec[ecSt] : undefined} />
          <Measure label="Température" v={r?.temperature_c} unit="°C" digits={1} />
        </div>
      </Panel>

      {/* 3. Curves */}
      <div className="grid gap-6 xl:grid-cols-2">
        <MilkChart kind="ph" history={history} />
        <MilkChart kind="ec" history={history} />
      </div>

      {/* 4. Summary + journal */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title="Bilan depuis l’ouverture"
          aside={
            <button
              type="button"
              onClick={() => downloadCsv(history)}
              disabled={!history.length}
              className="border border-ink/20 px-3 py-1.5 text-[13px] font-medium text-ink transition hover:bg-ink/[0.04] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Exporter (CSV)
            </button>
          }
        >
          <dl className="grid grid-cols-2 gap-px bg-ink/[0.064] text-[14px]">
            {[
              ["Mesures reçues", `${history.length}`],
              ["Lait normal", normalShare === null ? "—" : `${normalShare} % du temps`],
              ["pH min / moy. / max", phStats ? `${fr(phStats.min)} / ${fr(phStats.mean)} / ${fr(phStats.max)}` : "—"],
              ["Conductivité min / moy. / max", ecStats ? `${fr(ecStats.min)} / ${fr(ecStats.mean)} / ${fr(ecStats.max)} mS/cm` : "—"],
            ].map(([k, v]) => (
              <div key={k} className="bg-[#ffffff] px-5 py-4">
                <dt className="text-[12px] text-ink/55">{k}</dt>
                <dd className="mt-1 font-semibold tabular-nums text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="px-5 py-3 text-[12px] text-ink/55">Les 10 dernières minutes sont gardées tant que l’application reste ouverte.</p>
        </Panel>

        <Panel title="Dernières mesures">
          {recent.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-[14px] tabular-nums">
                <thead>
                  <tr className="text-left text-[12px] text-ink/55">
                    <th className="px-5 py-2 font-normal">Heure</th>
                    <th className="px-3 py-2 font-normal">pH</th>
                    <th className="px-3 py-2 font-normal">Cond. (mS/cm)</th>
                    <th className="hidden px-3 py-2 font-normal sm:table-cell">T (°C)</th>
                    <th className="px-5 py-2 font-normal">Résultat</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((p) => (
                    <tr key={p.t} className="border-t border-ink/[0.07]">
                      <td className="px-5 py-2 text-ink/68">{clock(p.t)}</td>
                      <td className="px-3 py-2">{p.ph?.toFixed(2) ?? "—"}</td>
                      <td className="px-3 py-2">{p.ec?.toFixed(2) ?? "—"}</td>
                      <td className="hidden px-3 py-2 sm:table-cell">{p.temp?.toFixed(1) ?? "—"}</td>
                      <td className="px-5 py-2 font-semibold" style={{ color: p.ok === null ? undefined : p.ok ? GREEN : RED }}>
                        {p.ok === null ? "—" : p.ok ? "Normal" : "Anormal"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-6 text-[14px] text-ink/55">Aucune mesure reçue pour l’instant.</p>
          )}
        </Panel>
      </div>

      {/* 5. Rule */}
      <Panel title="Règle de contrôle (identique à l’ESP32)">
        <div className="grid gap-px bg-ink/[0.064] md:grid-cols-2">
          <div className="bg-[#ffffff] p-5 text-[14px] leading-relaxed text-ink/80">
            <p>
              <span className="font-semibold" style={{ color: GREEN }}>Lait normal</span> : pH entre {fr(MILK_RULE.ph.min)} et {fr(MILK_RULE.ph.max)}{" "}
              <span className="font-semibold">et</span> conductivité entre {fr(MILK_RULE.ec.min)} et {fr(MILK_RULE.ec.max)} mS/cm (à 25 °C).
            </p>
            <p className="mt-2">
              <span className="font-semibold" style={{ color: RED }}>Lait anormal</span> : tout le reste, y compris une sonde débranchée ou hors du liquide.
            </p>
          </div>
          <div className="bg-[#ffffff] p-5 text-[13px] leading-relaxed text-ink/68">
            <p>La plage de pH est réglée sur la calibration de la sonde du prototype (un lait frais mesure normalement 6,6 – 6,8).</p>
            <p className="mt-2">Contrôle indicatif : il ne remplace pas une analyse de laboratoire et ne garantit pas la sécurité microbiologique du lait.</p>
          </div>
        </div>
      </Panel>

      {/* 6. Provenance */}
      <LiveProvenance roleLabel={roleLabel} />
    </div>
  );
}
