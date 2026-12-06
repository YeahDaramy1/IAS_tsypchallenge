// Langue de l'interface : français (texte source), anglais, derja tunisienne (écriture arabe, de droite à gauche).
// Les données (API, base, assistant) restent en français ; seule l'interface affichée est traduite.
import { ENTRIES } from "./dictionary";

export type Lang = "fr" | "en" | "tn";
export const LANGS: { id: Lang; label: string; short: string; html: string; dir: "ltr" | "rtl" }[] = [
  { id: "fr", label: "Français", short: "FR", html: "fr", dir: "ltr" },
  { id: "en", label: "English", short: "EN", html: "en", dir: "ltr" },
  { id: "tn", label: "تونسي", short: "تونسي", html: "ar-TN", dir: "rtl" },
];
const STORAGE_KEY = "milq.lang";

// ───────── Langue courante (store minimal, lisible hors de React) ─────────
let current: Lang = "fr";
const listeners = new Set<() => void>();

function readStored(): Lang {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v === "en" || v === "tn" ? v : "fr";
  } catch {
    return "fr";
  }
}
if (typeof window !== "undefined") current = readStored();

export const getLang = () => current;
export const getServerLang = (): Lang => "fr";
export function subscribeLang(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export function setLang(l: Lang) {
  if (l === current) return;
  current = l;
  try {
    window.localStorage.setItem(STORAGE_KEY, l);
  } catch {
    /* stockage indisponible : la langue reste valable pour cette page */
  }
  listeners.forEach((f) => f());
}

// ───────── Dictionnaire : clé = texte français ─────────
const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const exact: Record<"en" | "tn", Map<string, string>> = { en: new Map(), tn: new Map() };
interface Template {
  re: RegExp;
  en: string;
  tn: string;
}
const templates: Template[] = [];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

for (const [fr, en, tn] of ENTRIES) {
  const k = norm(fr);
  if (/\{\d\}/.test(k)) {
    const re = new RegExp(
      "^" + k.split(/(\{\d\})/).map((p) => (/^\{\d\}$/.test(p) ? `(?<g${p[1]}>.+?)` : escape(p))).join("") + "$",
      "s",
    );
    templates.push({ re, en, tn });
  } else {
    exact.en.set(k, en);
    exact.tn.set(k, tn);
  }
}
// Les modèles les plus longs (les plus précis) d'abord
templates.sort((a, b) => b.re.source.length - a.re.source.length);

const cache: Record<"en" | "tn", Map<string, string | null>> = { en: new Map(), tn: new Map() };
const HAS_LETTERS = /\p{L}{2}/u;

function lookup(text: string, lang: "en" | "tn", depth: number): string | null {
  const hit = exact[lang].get(text);
  if (hit !== undefined) return hit;
  if (depth > 2) return null;
  for (const t of templates) {
    const m = t.re.exec(text);
    if (!m?.groups) continue;
    const groups = m.groups;
    return t[lang].replace(/\{(\d)\}/g, (_, i: string) => {
      const v = groups[`g${i}`] ?? "";
      return lookup(v, lang, depth + 1) ?? v;
    });
  }
  return null;
}

/** Traduit un texte français affiché ; retourne le texte inchangé s'il n'est pas connu. */
export function translate(text: string, lang: Lang = current): string {
  if (lang === "fr" || !text || !HAS_LETTERS.test(text)) return text;
  const k = norm(text);
  const c = cache[lang];
  let out = c.get(k);
  if (out === undefined) {
    out = lookup(k, lang, 0);
    if (c.size > 5000) c.clear();
    c.set(k, out);
  }
  if (out === null) return text;
  // Conserve les espaces de début et de fin du nœud texte
  const lead = text.match(/^\s*/)?.[0] ?? "";
  const trail = text.match(/\s*$/)?.[0] ?? "";
  return lead + out + trail;
}
export const tr = (text: string) => translate(text);

// En écriture arabe (de droite à gauche), une valeur comme « 73.2 °C » ou « LOT-001 » doit rester lue de gauche à droite :
// chaque passage latin / chiffré est isolé (U+2066 … U+2069), sans rien changer au texte visible.
const LTR_RUN = /[\p{Script=Latin}\d°%≤≥<>−+][\p{Script=Latin}\d°%.,:;/+\-−=<>≤≥·×\s]*[\p{Script=Latin}\d°%]|[\p{Script=Latin}\d]/gu;
const ISOLATES = /[\u2066\u2069]/g;
export function isolateLtr(text: string): string {
  const clean = text.replace(ISOLATES, "");
  if (!/[\p{Script=Latin}\d]/u.test(clean)) return clean;
  return clean.replace(LTR_RUN, (run) => `\u2066${run}\u2069`);
}
export const stripIsolates = (text: string) => text.replace(ISOLATES, "");

/** Texte dessiné sur un canvas (écrans et marquages de la scène 3D) : traduit au moment du dessin. */
const CANVAS_PATCHED = Symbol.for("milq.i18n.canvas");
export function translateCanvas<T extends CanvasRenderingContext2D>(ctx: T): T {
  const c = ctx as T & { [CANVAS_PATCHED]?: boolean };
  if (c[CANVAS_PATCHED]) return ctx;
  const fill = ctx.fillText.bind(ctx);
  const stroke = ctx.strokeText.bind(ctx);
  ctx.fillText = (text: string, x: number, y: number, maxWidth?: number) => fill(translate(String(text)), x, y, maxWidth);
  ctx.strokeText = (text: string, x: number, y: number, maxWidth?: number) => stroke(translate(String(text)), x, y, maxWidth);
  c[CANVAS_PATCHED] = true;
  return ctx;
}

/**
 * Comme isolateLtr, mais sur une suite de nœuds texte voisins (« 3 000 » + « L ») : un passage latin / chiffré
 * qui s'étend sur plusieurs nœuds est isolé d'un seul tenant. Retourne le nouveau texte de chaque nœud.
 */
export function isolateLtrRuns(parts: string[]): string[] {
  const clean = parts.map((p) => p.replace(ISOLATES, ""));
  const joined = clean.join("");
  const opens = new Set<number>();
  const closes = new Set<number>();
  for (const m of joined.matchAll(LTR_RUN)) {
    opens.add(m.index);
    closes.add(m.index + m[0].length);
  }
  let pos = 0;
  return clean.map((p) => {
    let out = "";
    for (let i = 0; i < p.length; i++) {
      if (closes.has(pos + i) && i > 0) out += "⁩";
      if (opens.has(pos + i)) out += "⁦";
      out += p[i];
    }
    // Fin de passage au bout de ce nœud
    if (closes.has(pos + p.length) && p.length) out += "⁩";
    pos += p.length;
    return out;
  });
}
