import { Icon, type IconName } from "@/components/ui/Icon";
import { cx } from "@/lib/cx";

export type ProvenanceType = "reel" | "manuel" | "simule" | "algorithme";

type ProvenanceStyle = {
  label: string;
  icon: IconName;
  className: string;
};

// Monochrome, told apart by line style rather than colour; only "algorithme" uses the blue accent.
const provenanceStyles: Record<ProvenanceType, ProvenanceStyle> = {
  reel: {
    label: "Réel",
    icon: "reel",
    className: "border-ink/48 text-ink",
  },
  manuel: {
    label: "Manuel",
    icon: "manuel",
    className: "border-ink/18 text-ink/80",
  },
  simule: {
    label: "Simulé",
    icon: "simule",
    className: "border-dashed border-ink/42 text-ink/80",
  },
  algorithme: {
    label: "Algorithme",
    icon: "algorithme",
    className: "border-[#0369a1]/70 text-[#5b7fc4]",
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
        "inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[9.5px] uppercase leading-none tracking-[0.12em]",
        style.className,
        className,
      )}
    >
      <Icon name={style.icon} size={11} />
      {style.label}
    </span>
  );
}

export default ProvenanceBadge;
