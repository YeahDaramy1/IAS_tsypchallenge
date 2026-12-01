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
    className: "border-white/40 text-white",
  },
  manuel: {
    label: "Manuel",
    icon: "manuel",
    className: "border-white/15 text-white/65",
  },
  simule: {
    label: "Simulé",
    icon: "simule",
    className: "border-dashed border-white/35 text-white/65",
  },
  algorithme: {
    label: "Algorithme",
    icon: "algorithme",
    className: "border-[#2b3bff]/70 text-[#9aa4ff]",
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
