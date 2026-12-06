"use client";

import { ProvenanceBadge } from "@/components/ProvenanceBadge";
import { age, useEsp32Live, type EspState } from "@/lib/esp32";
import { MILK_RULE, STATUS_LABEL, indicatorStatus } from "@/lib/milkRule";

const tone = (ok: boolean) => (ok ? "text-[#1e7b34]" : "text-[#b42318]");

function Value({ label, v, unit, digits }: { label: string; v: number | null | undefined; unit: string; digits: number }) {
  return (
    <div>
      <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/55">{label}</div>
      <div className="mt-1 text-[24px] font-semibold tabular-nums text-ink">
        {v === null || v === undefined ? "—" : v.toFixed(digits)}
        {unit ? <span className="ml-1 text-[14px] font-normal text-ink/55">{unit}</span> : null}
      </div>
    </div>
  );
}

/** Verdict of the board's milk check, with each value against its normal range. */
function MilkVerdict({ live }: { live: EspState }) {
  const r = live.data?.reading;
  if (!r) return <p className="mt-4 text-[14px] text-ink/68">{live.data?.errors.esp32 ? "En attente d’une mesure de l’ESP32." : "Analyse en cours…"}</p>;
  if (r.milk_ok === null)
    return <p className="mt-4 text-[14px] text-ink/68">Cet ESP32 n’envoie pas encore le contrôle du lait : téléversez le sketch « contrôle du lait ».</p>;
  const rows = [
    { key: "ph" as const, v: r.ph, digits: 2 },
    { key: "ec" as const, v: r.conductivity_mS_cm, digits: 2 },
  ];
  return (
    <div className="mt-4 space-y-3">
      <p className={`text-[22px] font-semibold ${tone(r.milk_ok)}`}>{r.milk_ok ? "Lait normal" : "Lait anormal"}</p>
      {r.reason ? <p className="text-[13px] text-ink/68">Motif : {r.reason}</p> : null}
      <ul className="space-y-1.5">
        {rows.map(({ key, v, digits }) => {
          const rule = MILK_RULE[key];
          const st = indicatorStatus(v, rule);
          return (
            <li key={key} className="text-[14px] leading-snug">
              <span className="font-medium text-ink">{rule.label}</span> {v !== null ? <span className="tabular-nums">{v.toFixed(digits)}</span> : null} ·{" "}
              <span className={`font-semibold ${tone(st === "normal")}`}>{STATUS_LABEL[st]}</span>
              <span className="text-ink/55">
                {" "}
                (normal {rule.min.toLocaleString("fr-FR")} – {rule.max.toLocaleString("fr-FR")} {rule.unit})
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-[12px] text-ink/55">Contrôle indicatif : ne garantit pas la sécurité microbiologique du lait.</p>
    </div>
  );
}

/** « Provenance des données » with live values: ESP32 reading (Réel) and its milk check (Algorithme). */
export function LiveProvenance({ roleLabel }: { roleLabel?: string }) {
  const live = useEsp32Live();
  const { data, error } = live;
  const r = data?.reading;
  const fresh = !!data && !data.stale && !!r;
  return (
    <section className="app-panel border border-ink/[0.11] bg-[#ffffff]">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink/[0.11] px-5 py-4">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68">Provenance des données</h2>
        <p className="flex items-center gap-2 text-[13px] text-ink/68">
          <span className={`size-2.5 rounded-full ${fresh ? "bg-[#1e7b34]" : "bg-ink/25"}`} aria-hidden />
          {error ? "application injoignable" : !data ? "connexion à l’ESP32…" : fresh ? `ESP32 en direct · ${age(data.fetchedAt)}` : `ESP32 sans réponse · dernière mesure ${age(data.fetchedAt)}`}
        </p>
      </div>

      <div className="grid gap-px bg-ink/[0.064] lg:grid-cols-2">
        <div className="bg-[#ffffff] p-5">
          <ProvenanceBadge type="reel" />
          <p className="mt-4 text-[14px] text-ink">Mesure capteur · ESP32 ({data?.source.replace(/^https?:\/\//, "") ?? "—"})</p>
          <div className={`mt-4 grid grid-cols-3 gap-4 ${fresh ? "" : "opacity-50"}`}>
            <Value label="pH" v={r?.ph} unit="" digits={2} />
            <Value label="Conductivité" v={r?.conductivity_mS_cm} unit="mS/cm" digits={2} />
            <Value label="Température" v={r?.temperature_c} unit="°C" digits={1} />
          </div>
          {data?.errors.esp32 ? <p className="mt-2 text-[13px] text-[#b42318]">{data.errors.esp32}</p> : null}
        </div>

        <div className="bg-[#ffffff] p-5">
          <ProvenanceBadge type="algorithme" />
          <p className="mt-4 text-[14px] text-ink">Résultat calculé · contrôle du lait de l’ESP32</p>
          <div className={fresh ? "" : "opacity-60"}>
            <MilkVerdict live={live} />
          </div>
        </div>

        <div className="bg-[#ffffff] p-5">
          <ProvenanceBadge type="manuel" />
          <p className="mt-4 text-[14px] text-ink">Saisie utilisateur</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink/68">Donnée saisie à la main par un opérateur.</p>
        </div>
        <div className="bg-[#ffffff] p-5">
          <ProvenanceBadge type="simule" />
          <p className="mt-4 text-[14px] text-ink">Jeu de test</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink/68">Donnée simulée par le jumeau numérique.</p>
        </div>
      </div>
      {roleLabel ? (
        <div className="border-t border-ink/[0.11] px-5 py-3 font-mono text-[11px] uppercase tracking-[0.14em] text-ink/55">
          Rôle actif : <span className="text-ink/80">{roleLabel}</span>
        </div>
      ) : null}
    </section>
  );
}
