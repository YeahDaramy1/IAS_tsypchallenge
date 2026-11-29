import { Icon, type IconName } from "@/components/ui/Icon";
import { cx } from "@/lib/cx";

export type ProvenanceType = "reel" | "manuel" | "simule" | "algorithme";

type ProvenanceStyle = {
  label: string;
  icon: IconName;
  className: string;
};

const provenanceStyles: Record<ProvenanceType, ProvenanceStyle> = {
  reel: {
    label: "Réel",
    icon: "reel",
    className:
      "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  manuel: {
    label: "Manuel",
    icon: "manuel",
    className:
      "border-sky-300 bg-sky-100 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300",
  },
  simule: {
    label: "Simulé",
    icon: "simule",
    className:
      "border-dashed border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/15 dark:text-amber-300",
  },
  algorithme: {
    label: "Algorithme",
    icon: "algorithme",
    className:
      "border-violet-300 bg-violet-100 text-violet-800 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-300",
  },
};

export type ProvenanceBadgeProps = {
  type: ProvenanceType;
  className?: string;
};

export function ProvenanceBadge({ type, className }: ProvenanceBadgeProps) {
  const style = provenanceStyles[type];

  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none",
        style.className,
        className,
      )}
    >
      <Icon name={style.icon} size={13} />
      {style.label}
    </span>
  );
}

export default ProvenanceBadge;
