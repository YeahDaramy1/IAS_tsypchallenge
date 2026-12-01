import Image from "next/image";

/**
 * Full-bleed background photo for a landing section: slowly drifting, darkened by a
 * gradient so text on top stays readable. `fade` says from which side the black comes in.
 */
export default function BgImage({
  src,
  alt = "",
  opacity = 0.55,
  fade = "left",
  position = "center",
  className = "",
  flip = false,
}: {
  src: string;
  alt?: string;
  opacity?: number;
  fade?: "left" | "right" | "bottom" | "radial" | "hero";
  position?: string;
  className?: string;
  flip?: boolean;
}) {
  const overlay = {
    left: "linear-gradient(90deg, #000 0%, rgba(0,0,0,0.92) 32%, rgba(0,0,0,0.35) 70%, rgba(0,0,0,0.6) 100%)",
    right: "linear-gradient(270deg, #000 0%, rgba(0,0,0,0.92) 32%, rgba(0,0,0,0.35) 70%, rgba(0,0,0,0.6) 100%)",
    bottom: "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.25) 40%, #000 100%)",
    radial: "radial-gradient(70% 70% at 50% 50%, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.85) 70%, #000 100%)",
    // black hole in the middle (for the sphere), factory visible around it
    hero: "radial-gradient(34% 46% at 50% 46%, #000 0%, rgba(0,0,0,0.92) 45%, rgba(0,0,0,0.35) 80%, rgba(0,0,0,0.2) 100%)",
  }[fade];
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      <div className="landing-drift absolute inset-0" style={{ opacity }}>
        <Image src={src} alt={alt} fill sizes="100vw" className="object-cover" style={{ objectPosition: position, transform: flip ? "scaleX(-1)" : undefined }} />
      </div>
      <div className="absolute inset-0" style={{ background: overlay }} />
      {/* top/bottom feather so sections blend into the black page */}
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black to-transparent" />
    </div>
  );
}
