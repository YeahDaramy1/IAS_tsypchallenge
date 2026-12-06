"use client";

import { LANGS, setLang } from "@/lib/i18n/core";
import { useLang } from "@/lib/i18n/react";

/** Choix de la langue de l'interface (français, anglais, derja tunisienne). */
export function LanguageSwitcher({ className = "", variant = "box" }: { className?: string; variant?: "box" | "pill" }) {
  const lang = useLang();
  if (variant === "pill") {
    // Style de la page d'accueil : capsule blanche, langue active en pastille foncée
    return (
      <div role="group" aria-label="Langue" translate="no" dir="ltr" className={`mq-lang ${className}`}>
        {LANGS.map((l) => (
          <button
            key={l.id}
            type="button"
            lang={l.html}
            title={l.label}
            aria-pressed={lang === l.id}
            onClick={() => setLang(l.id)}
            className={lang === l.id ? "on" : undefined}
          >
            {l.short}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div
      role="group"
      aria-label="Langue"
      translate="no"
      dir="ltr"
      className={`inline-flex shrink-0 border border-ink/[0.14] bg-white/80 ${className}`}
    >
      {LANGS.map((l) => (
        <button
          key={l.id}
          type="button"
          lang={l.html}
          title={l.label}
          aria-pressed={lang === l.id}
          onClick={() => setLang(l.id)}
          className={`px-2 py-1 font-mono text-[11px] tracking-[0.06em] transition-colors ${
            lang === l.id ? "bg-[#0369a1] text-white" : "text-ink/68 hover:bg-ink/[0.05] hover:text-ink"
          }`}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}
