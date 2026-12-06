import type { CardIcon } from "./content";

/** Card icons (viewBox 200, drawn in the stage colour). */
export function Icon({ name }: { name: CardIcon }) {
  if (name === "drops") {
    const drop = (x: number, y: number, s: number, r: number, delay: number) => (
      <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
        <g className="bob" style={{ animationDelay: `${delay}s` }}>
          <path d="M0 -50 C0 -50 -32 -8 -32 14 A32 32 0 0 0 32 14 C32 -8 0 -50 0 -50Z" fill="currentColor" />
          <path d="M-14 12 A14 14 0 0 0 -2 28" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
        </g>
      </g>
    );
    return (
      <svg className="mq-ico" viewBox="0 0 200 200" aria-hidden>
        {drop(66, 116, 1, -14, 0)}
        {drop(130, 74, 0.9, 12, 0.3)}
        {drop(140, 150, 0.72, 30, 0.6)}
      </svg>
    );
  }
  if (name === "thermo") {
    return (
      <svg className="mq-ico wig" viewBox="0 0 200 200" aria-hidden>
        <path d="M84 40 a16 16 0 0 1 32 0 v74 a32 32 0 1 1 -32 0z" fill="none" stroke="currentColor" strokeWidth="6" />
        <circle cx="100" cy="140" r="20" fill="currentColor" />
        <path d="M100 136 V62" stroke="currentColor" strokeWidth="10" strokeLinecap="round" />
        <path d="M128 58 h18 M128 78 h12 M128 98 h18" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "check") {
    return (
      <svg className="mq-ico wig" viewBox="0 0 200 200" aria-hidden>
        <rect x="52" y="52" width="96" height="96" rx="18" fill="none" stroke="currentColor" strokeWidth="6" />
        <path d="M78 104 l16 16 30-36" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg className="mq-ico" viewBox="0 0 200 200" aria-hidden>
      <path d="M100 92 L150 118 V166 L100 192 L50 166 V118Z" fill="currentColor" />
      <path d="M50 118 L100 144 L150 118 M100 144 V192" fill="none" stroke="#fff" strokeWidth="6" strokeLinejoin="round" />
      <path className="steam" d="M80 80 q-10 -14 0 -28 q10 -14 0 -28" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
      <path className="steam" d="M120 80 q-10 -14 0 -28 q10 -14 0 -28" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}
