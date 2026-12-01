import Image from "next/image";
import type { ReactNode } from "react";

/** Photo used as backdrop for each section of the app (generated dairy-plant imagery). */
export function sectionImage(path: string): string {
  if (path.startsWith("/production")) return "/landing/stockage.jpg";
  if (path.startsWith("/operations")) return "/landing/pasteurisation.jpg";
  if (path.startsWith("/analyse-lait")) return "/landing/lait.jpg";
  if (path.startsWith("/evenements") || path.startsWith("/investigation") || path.startsWith("/consommables"))
    return "/landing/capteur.jpg";
  return "/landing/usine.jpg";
}

/**
 * Section banner in the landing-page style: dark plant photo drifting slowly behind the title,
 * a blue horizon glow, and a scan line sweeping the bottom edge.
 */
export function SectionHero({
  image,
  eyebrow,
  title,
  children,
  aside,
}: {
  image: string;
  eyebrow: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header className="app-enter relative -mx-4 -mt-8 overflow-hidden border-b border-white/[0.08] sm:-mx-6 lg:-mx-10">
      <div aria-hidden className="absolute inset-0">
        <div className="landing-drift absolute inset-0 opacity-60">
          <Image src={image} alt="" fill priority sizes="100vw" className="object-cover" />
        </div>
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#000_0%,rgba(0,0,0,0.88)_38%,rgba(0,0,0,0.35)_75%,rgba(0,0,0,0.55)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black to-transparent" />
        <div className="landing-horizon absolute inset-x-0 -bottom-10 h-40 opacity-60" />
      </div>
      <div className="relative flex min-h-[300px] flex-wrap items-end justify-between gap-6 px-4 pb-10 pt-16 sm:px-6 lg:px-10">
        <div className="min-w-0 max-w-2xl">
          <div className="app-rise font-mono text-[10px] uppercase tracking-[0.2em] text-white/55" style={{ ["--i" as string]: 0 }}>
            {eyebrow}
          </div>
          <h1
            className="app-rise mt-4 text-[clamp(2.1rem,4vw,3.4rem)] font-normal leading-[1.02] tracking-[-0.04em]"
            style={{ ["--i" as string]: 1 }}
          >
            {title}
          </h1>
          {children ? (
            <div className="app-rise mt-4 text-[15px] leading-relaxed text-white/65" style={{ ["--i" as string]: 2 }}>
              {children}
            </div>
          ) : null}
        </div>
        {aside ? (
          <div className="app-rise" style={{ ["--i" as string]: 3 }}>
            {aside}
          </div>
        ) : null}
      </div>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-px overflow-hidden">
        <div className="app-scan h-full w-1/2" />
      </div>
    </header>
  );
}
