"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { LANGS, isolateLtrRuns, translate, type Lang } from "@/lib/i18n/core";
import { useLang } from "@/lib/i18n/react";

/**
 * Traduit le texte affiché (nœuds texte et attributs d'accessibilité) dans la langue choisie.
 * Le texte source reste le français ; une zone marquée translate="no" (saisie, réponse de l'assistant) n'est pas touchée.
 */
const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "CODE", "PRE"]);

// Texte français d'origine et dernière valeur écrite, rangés sur le nœud (clé globale : survit au rechargement du module)
const SRC = Symbol.for("milq.i18n.src");
const OUT = Symbol.for("milq.i18n.out");
const ASRC = Symbol.for("milq.i18n.attrSrc");
const AOUT = Symbol.for("milq.i18n.attrOut");
type Tagged = { [SRC]?: string; [OUT]?: string };
type TaggedEl = { [ASRC]?: Map<string, string>; [AOUT]?: Map<string, string> };

/** Le nœud appartient-il déjà à React (hydraté ou créé côté client) ? Sinon le modifier casserait l'hydratation. */
function owned(el: Element | null): boolean {
  if (!el) return false;
  for (const k in el) if (k.startsWith("__reactFiber$")) return true;
  return false;
}

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName) || e.getAttribute("translate") === "no" || (e as HTMLElement).isContentEditable) return true;
  }
  return false;
}

/** Texte source (français) du nœud, mis à jour si React l'a changé depuis la dernière écriture. */
function sourceOf(node: Text): string {
  const t = node as Tagged;
  const now = node.nodeValue ?? "";
  if (t[OUT] !== now) t[SRC] = now;
  return t[SRC] ?? now;
}

function write(node: Text, value: string) {
  if (node.nodeValue !== value) node.nodeValue = value;
  (node as Tagged)[OUT] = value;
}

/**
 * Traduit les nœuds texte directs d'un élément. En derja, une suite de nœuds voisins sans lettre arabe
 * (ex. « 3000 » + « L ») est isolée d'un seul tenant pour rester lue de gauche à droite.
 */
function translateChildren(el: Element, lang: Lang) {
  let run: Text[] = [];
  const flush = () => {
    if (!run.length) return;
    const out = run.map((n) => translate(sourceOf(n), lang));
    if (lang === "tn") {
      const isolated = isolateLtrRuns(out);
      isolated.forEach((s, i) => write(run[i], s));
    } else out.forEach((s, i) => write(run[i], s));
    run = [];
  };
  for (const c of el.childNodes) {
    if (c.nodeType === Node.TEXT_NODE) run.push(c as Text);
    else if (c.nodeType !== Node.COMMENT_NODE) flush();
  }
  flush();
}

function translateAttrs(el: Element, lang: Lang) {
  const t = el as TaggedEl;
  for (const a of ATTRS) {
    const now = el.getAttribute(a);
    if (now == null) continue;
    const orig = (t[ASRC] ??= new Map());
    const wr = (t[AOUT] ??= new Map());
    if (wr.get(a) !== now) orig.set(a, now);
    const out = translate(orig.get(a) ?? now, lang);
    if (out !== now) el.setAttribute(a, out);
    wr.set(a, out);
  }
}

function visit(el: Element, lang: Lang) {
  if (!owned(el)) return;
  translateAttrs(el, lang);
  translateChildren(el, lang);
}

function walk(root: Node, lang: Lang) {
  if (root.nodeType === Node.TEXT_NODE) {
    const p = root.parentElement;
    if (p && !skipped(p)) visit(p, lang);
    return;
  }
  if (!(root instanceof Element) || skipped(root)) return;
  visit(root, lang);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) =>
      SKIP.has((n as Element).tagName) || (n as Element).getAttribute("translate") === "no"
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  for (let n = it.nextNode(); n; n = it.nextNode()) visit(n as Element, lang);
}

let titleSource: string | null = null;
function translateTitle(lang: Lang) {
  const now = document.title;
  if (titleSource === null || now !== translate(titleSource, lang)) titleSource = now;
  const out = translate(titleSource, lang);
  if (out !== now) document.title = out;
}

export function DomTranslator() {
  const lang = useLang();
  const pathname = usePathname();

  useEffect(() => {
    const meta = LANGS.find((l) => l.id === lang) ?? LANGS[0];
    document.documentElement.lang = meta.html;
    document.documentElement.dir = meta.dir;
    const sweep = () => {
      walk(document.body, lang);
      translateTitle(lang);
    };
    sweep();
    // Les parties de la page hydratées un peu plus tard sont reprises par quelques passages différés
    const timers = [150, 600, 1500, 3500].map((ms) => window.setTimeout(sweep, ms));

    const obs = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "characterData") walk(r.target, lang);
        else if (r.type === "attributes") {
          const el = r.target as Element;
          if (!skipped(el) && owned(el)) translateAttrs(el, lang);
        } else {
          r.addedNodes.forEach((n) => walk(n, lang));
          if (r.target instanceof Element && !skipped(r.target)) visit(r.target, lang);
        }
      }
    });
    obs.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });
    const titleObs = new MutationObserver(() => translateTitle(lang));
    titleObs.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      obs.disconnect();
      titleObs.disconnect();
    };
  }, [lang, pathname]);

  return null;
}
