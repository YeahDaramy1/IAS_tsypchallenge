import { useId } from "react";

/**
 * A storage tank drawn as a small stainless silo, filled with milk to `levelPct` (0–100) with a gently moving
 * surface. Decorative: the level is also given as text next to it.
 */
export function MilkTank({
  levelPct,
  variant = "milk",
  className = "",
}: {
  levelPct: number;
  variant?: "milk" | "cip";
  className?: string;
}) {
  const clip = useId();
  const level = Math.max(0, Math.min(100, levelPct));
  const top = 6 + (1 - level / 100) * 30; // inner height 30 px, from y = 6 to 36
  const fill = variant === "milk" ? "#ffffff" : "#e7eef9";
  return (
    <svg aria-hidden viewBox="0 0 26 42" className={`h-[42px] w-[26px] shrink-0 ${className}`}>
      <defs>
        <clipPath id={clip}>
          <rect x="4" y="6" width="18" height="30" rx="3" />
        </clipPath>
      </defs>
      <rect x="3" y="2" width="20" height="35" rx="6" fill="#eef1f4" stroke="#8a96a3" strokeWidth="1.2" />
      <g clipPath={`url(#${clip})`}>
        <rect x="4" y={top} width="18" height={42 - top} fill={fill} style={{ transition: "y 1s ease-out, height 1s ease-out" }} />
        {level > 0 && (
          <path
            className="milk-tank-surface"
            d={`M2 ${top} q 3 -1.6 6 0 t 6 0 t 6 0 t 6 0 t 6 0 v 2 h -30 z`}
            fill={fill}
            stroke="#0369a1"
            strokeWidth="0.8"
          />
        )}
      </g>
      <line x1="7" y1="38" x2="7" y2="41" stroke="#8a96a3" strokeWidth="1.2" />
      <line x1="19" y1="38" x2="19" y2="41" stroke="#8a96a3" strokeWidth="1.2" />
    </svg>
  );
}
