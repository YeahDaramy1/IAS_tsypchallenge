/** The MilQ name set in the UI face: no gradient, no ornament. Size it with font-size on className. */
export function MilqWordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-[-0.02em] text-ink ${className}`}>MilQ</span>;
}
