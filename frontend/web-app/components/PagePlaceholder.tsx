"use client";

import { usePathname } from "next/navigation";
import {
  ProvenanceBadge,
  type ProvenanceType,
} from "@/components/ProvenanceBadge";
import { getNavMeta } from "@/components/navigation/navConfig";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { Icon } from "@/components/ui/Icon";
import { AppReveal } from "@/components/app/Reveal";
import { SectionHero, sectionImage } from "@/components/app/SectionHero";

const provenanceExamples: Array<{
  title: string;
  detail: string;
  type: ProvenanceType;
}> = [
  { title: "Mesure capteur", detail: "Donnée issue d’un capteur de la ligne.", type: "reel" },
  { title: "Saisie utilisateur", detail: "Donnée saisie à la main par un opérateur.", type: "manuel" },
  { title: "Jeu de test", detail: "Donnée simulée par le jumeau numérique.", type: "simule" },
  { title: "Résultat calculé", detail: "Résultat produit par un algorithme.", type: "algorithme" },
];

// Decorative trend used by the module previews (no data: drawn shape only).
const PREVIEW_PATH = "M0,46 C14,44 20,30 32,32 S52,48 64,36 S84,12 100,18";

function PreviewCard({ title, kind, i }: { title: string; kind: "chart" | "list" | "kpi"; i: number }) {
  return (
    <div className="app-panel border border-white/[0.08] bg-[#0b0b0d]">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/60">{title}</span>
        <span className="border border-dashed border-white/20 px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/40">
          Aperçu
        </span>
      </div>
      <div className="p-4">
        {kind === "chart" && (
          <svg viewBox="0 0 100 56" preserveAspectRatio="none" className="h-28 w-full" aria-hidden>
            {[14, 28, 42].map((y) => (
              <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={`${PREVIEW_PATH} L100,56 L0,56 Z`} fill="#2b3bff" fillOpacity="0.08" />
            <path
              d={PREVIEW_PATH}
              pathLength={1}
              className="app-draw"
              fill="none"
              stroke="#4453ff"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
              style={{ animationDelay: `${0.3 + i * 0.2}s` }}
            />
          </svg>
        )}
        {kind === "list" && (
          <div className="space-y-3 py-1">
            {[92, 74, 86, 60].map((w, k) => (
              <div key={k} className="flex items-center gap-3">
                <span className="size-[6px] shrink-0 bg-white/20" />
                <span className="app-shimmer h-2.5" style={{ width: `${w}%`, animationDelay: `${k * 0.15}s` }} />
              </div>
            ))}
          </div>
        )}
        {kind === "kpi" && (
          <div className="grid grid-cols-2 gap-4 py-1">
            {[0, 1, 2, 3].map((k) => (
              <div key={k}>
                <span className="app-shimmer block h-2 w-2/3" style={{ animationDelay: `${k * 0.12}s` }} />
                <span className="app-shimmer mt-2.5 block h-5 w-full" style={{ animationDelay: `${k * 0.12 + 0.2}s` }} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PagePlaceholder() {
  const pathname = usePathname();
  const { role, roleLabel } = useCurrentRole();
  const meta = getNavMeta(pathname, role);

  return (
    <div className="space-y-10">
      <SectionHero
        image={sectionImage(meta.path)}
        eyebrow={
          <span className="inline-flex items-center gap-2">
            <Icon name={meta.icon} size={13} className="text-white/60" />
            Rubrique en préparation
          </span>
        }
        title={meta.label}
        aside={
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
            {meta.readOnly ? (
              <span className="inline-flex items-center gap-1.5 border border-white/15 bg-black/40 px-2.5 py-1.5 text-white/65">
                <Icon name="lock" size={12} />
                Lecture seule
              </span>
            ) : null}
            <span className="border border-white/10 bg-black/40 px-2.5 py-1.5 normal-case tracking-normal text-white/50">
              {meta.path}
            </span>
          </div>
        }
      >
        <p>{meta.hint ?? "Cette rubrique sera alimentée par les données de la ligne."}</p>
      </SectionHero>

      <section>
        <AppReveal>
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/55">Modules prévus</h2>
            <span className="text-[13px] text-white/40">Aperçu de la mise en page, sans données.</span>
          </div>
        </AppReveal>
        <div className="grid gap-4 md:grid-cols-3">
          <AppReveal delay={0}>
            <PreviewCard title="Tendance" kind="chart" i={0} />
          </AppReveal>
          <AppReveal delay={120}>
            <PreviewCard title="Indicateurs" kind="kpi" i={1} />
          </AppReveal>
          <AppReveal delay={240}>
            <PreviewCard title="Derniers éléments" kind="list" i={2} />
          </AppReveal>
        </div>
      </section>

      <AppReveal>
        <section className="app-panel border border-white/[0.08] bg-[#0b0b0d]">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.08] px-5 py-4">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/55">
              Provenance des données
            </h2>
            <p className="text-[13px] text-white/40">Chaque valeur affichée indique son origine.</p>
          </div>
          <div className="grid gap-px bg-white/[0.08] sm:grid-cols-2 lg:grid-cols-4">
            {provenanceExamples.map((example, i) => (
              <div
                key={example.type}
                className="app-rise bg-[#0b0b0d] p-5 transition-colors duration-300 hover:bg-[#101013]"
                style={{ ["--i" as string]: i }}
              >
                <ProvenanceBadge type={example.type} />
                <p className="mt-5 text-[14px] text-white">{example.title}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-white/50">{example.detail}</p>
              </div>
            ))}
          </div>
          <div className="border-t border-white/[0.08] px-5 py-3 font-mono text-[10px] uppercase tracking-[0.14em] text-white/35">
            Aucune donnée métier pour l’instant · Rôle actif : <span className="text-white/70">{roleLabel}</span>
          </div>
        </section>
      </AppReveal>
    </div>
  );
}

export default PagePlaceholder;
