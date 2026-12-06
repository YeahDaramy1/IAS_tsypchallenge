"use client";

import { usePathname } from "next/navigation";
import { getNavMeta } from "@/components/navigation/navConfig";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { AppReveal } from "@/components/app/Reveal";
import { PageTitle } from "@/components/app/SectionHero";
import { LiveProvenance } from "@/components/app/LiveProvenance";


// Decorative trend used by the module previews (no data: drawn shape only).
const PREVIEW_PATH = "M0,46 C14,44 20,30 32,32 S52,48 64,36 S84,12 100,18";

function PreviewCard({ title, kind, i }: { title: string; kind: "chart" | "list" | "kpi"; i: number }) {
  return (
    <div className="app-panel border border-ink/[0.11] bg-[#ffffff]">
      <div className="flex items-center justify-between border-b border-ink/[0.11] px-4 py-3">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68">{title}</span>
        <span className="border border-dashed border-ink/24 px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink/55">
          Aperçu
        </span>
      </div>
      <div className="p-4">
        {kind === "chart" && (
          <svg viewBox="0 0 100 56" preserveAspectRatio="none" className="h-28 w-full" aria-hidden>
            {[14, 28, 42].map((y) => (
              <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="rgba(23,37,54,0.06)" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={`${PREVIEW_PATH} L100,56 L0,56 Z`} fill="#0369a1" fillOpacity="0.08" />
            <path
              d={PREVIEW_PATH}
              pathLength={1}
              className="app-draw"
              fill="none"
              stroke="#075985"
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
                <span className="size-[6px] shrink-0 bg-ink/10" />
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
      <PageTitle>{meta.label}</PageTitle>

      <section>
        <AppReveal>
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/68">Modules prévus</h2>
            <span className="text-[13px] text-ink/55">Aperçu de la mise en page, sans données.</span>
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
        <LiveProvenance roleLabel={roleLabel} />
      </AppReveal>
    </div>
  );
}

export default PagePlaceholder;
