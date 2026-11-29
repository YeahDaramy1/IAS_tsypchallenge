"use client";

import { usePathname } from "next/navigation";
import {
  ProvenanceBadge,
  type ProvenanceType,
} from "@/components/ProvenanceBadge";
import { getNavMeta } from "@/components/navigation/navConfig";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { Icon } from "@/components/ui/Icon";

const provenanceExamples: Array<{
  title: string;
  detail: string;
  type: ProvenanceType;
}> = [
  {
    title: "Mesure capteur",
    detail: "Badge pour une donnée réelle.",
    type: "reel",
  },
  {
    title: "Saisie utilisateur",
    detail: "Badge pour une donnée manuelle.",
    type: "manuel",
  },
  {
    title: "Jeu de test",
    detail: "Badge pour une donnée simulée.",
    type: "simule",
  },
  {
    title: "Résultat calculé",
    detail: "Badge pour un résultat d’algorithme.",
    type: "algorithme",
  },
];

export function PagePlaceholder() {
  const pathname = usePathname();
  const { role, roleLabel } = useCurrentRole();
  const meta = getNavMeta(pathname, role);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300">
            <Icon name={meta.icon} size={22} />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Page de démonstration
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              {meta.label}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {meta.hint ?? "Placeholder de navigation pour cette rubrique."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {meta.readOnly ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              <Icon name="lock" size={14} />
              Lecture seule
            </span>
          ) : null}
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            {meta.path}
          </span>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Provenance des données</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Exemple d’utilisation de {"<ProvenanceBadge />"}.
          </p>
        </div>
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {provenanceExamples.map((example) => (
            <div
              key={example.type}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {example.title}
                </span>
                <ProvenanceBadge type={example.type} />
              </div>
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                {example.detail}
              </p>
            </div>
          ))}
        </div>
        <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Aucune donnée métier n’est affichée dans cette démonstration. Rôle
          actif : <span className="font-medium">{roleLabel}</span>.
        </div>
      </section>
    </div>
  );
}

export default PagePlaceholder;
