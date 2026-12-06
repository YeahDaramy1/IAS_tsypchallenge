"use client";

import { Fragment, useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { getLang } from "@/lib/i18n/core";
import { useSessionUser } from "@/components/auth/AuthGate";
import { Icon } from "@/components/ui/Icon";
import { ParticleBall } from "./ParticleBall";

type Msg = { id: number; role: "user" | "assistant" | "error"; text: string; tools?: string[] };

const SUGGESTIONS = [
  "Quelle machine a un problème ?",
  "Que se passe-t-il dans le jumeau 3D ?",
  "Quelle est la température du pasteurisateur ?",
  "Le CIP est dans quelle phase ?",
  "Quels lots sont touchés par l'incident ?",
];
const TOOL_LABEL: Record<string, string> = {
  etat_usine: "état de l'usine",
  etat_equipement: "équipement",
  chercher_procedure: "procédures",
  historique: "historique",
  lots_exposes: "lots exposés",
  etat_jumeau: "jumeau 3D",
};
const MAX = 1000;

/** **bold** → <strong>; everything else stays plain text (no HTML is ever injected). */
function Rich({ text }: { text: string }): ReactNode {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-medium text-ink">{part}</strong> : <Fragment key={i}>{part}</Fragment>));
}

/**
 * Floating assistant for the dashboard: a bubble that opens the plant chatbot (milq, Ollama + tools + procedures).
 * Questions go through /api/chat, which needs the signed-in session; the bubble is hidden without one.
 */
export function ChatBubble() {
  const user = useSessionUser();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [hot, setHot] = useState(false);
  const bubble = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const next = useRef(1);
  const titleId = useId();

  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs, busy, open]);
  useEffect(() => () => abort.current?.abort(), []);

  const close = useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(() => bubble.current?.focus());
  }, []);

  const ask = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    const add = (m: Omit<Msg, "id">) => setMsgs((x) => [...x, { ...m, id: next.current++ }]);
    add({ role: "user", text });
    setInput("");
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
        body: JSON.stringify({ message: text, langue: getLang() }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        add({ role: "error", text: data?.message ?? (res.status === 401 ? "Session expirée : reconnectez-vous." : "L'assistant est indisponible.") });
        return;
      }
      // Streamed answer (NDJSON): text lines appear as they are written; the final event replaces them with the
      // checked answer (the server's safeguards may change it).
      const id = next.current++;
      setMsgs((x) => [...x, { id, role: "assistant", text: "" }]);
      const update = (f: (m: Msg) => Msg) => setMsgs((x) => x.map((m) => (m.id === id ? f(m) : m)));
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let finished = false;
      const handle = (line: string) => {
        if (!line.trim()) return;
        let ev: { t?: unknown; fin?: unknown; outils?: unknown; erreur?: unknown };
        try {
          ev = JSON.parse(line);
        } catch {
          return;
        }
        if (typeof ev.t === "string") {
          const t = ev.t;
          update((m) => ({ ...m, text: m.text + t }));
        } else if (typeof ev.fin === "string") {
          finished = true;
          const fin = ev.fin;
          const tools = Array.isArray(ev.outils) ? ev.outils.filter((o): o is string => typeof o === "string") : [];
          update((m) => ({ ...m, text: fin, tools }));
        } else if (typeof ev.erreur === "string") {
          finished = true;
          const err = ev.erreur;
          update((m) => ({ ...m, role: "error", text: err }));
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        lines.forEach(handle);
      }
      handle(buffer);
      if (!finished) {
        update((m) => (m.text ? { ...m, text: `${m.text}\n\n(réponse interrompue)` } : { ...m, role: "error", text: "L'assistant n'a pas répondu." }));
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) add({ role: "error", text: "Connexion impossible avec l'assistant." });
    } finally {
      if (abort.current === ctrl) abort.current = null;
      setBusy(false);
    }
  }, [busy]);

  const reset = () => {
    abort.current?.abort();
    setMsgs([]);
    setBusy(false);
    field.current?.focus();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(input);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void ask(input);
    }
  };

  if (!user) return null;

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-labelledby={titleId}
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="app-enter fixed inset-x-3 bottom-[7.5rem] z-40 flex max-h-[min(600px,calc(100vh-9rem))] min-h-[360px] flex-col border border-ink/12 bg-[#ffffff] shadow-[0_24px_60px_-28px_rgba(23,37,54,0.3)] sm:inset-x-auto sm:bottom-[8.5rem] sm:right-5 sm:w-[400px]"
        >
          <header className="flex items-center gap-3 border-b border-ink/[0.11] px-4 py-3">
            <span className="grid size-8 place-items-center bg-[#0369a1] text-white">
              <Icon name="chat" size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink">Assistant usine</h2>
              <p className="truncate text-[11.5px] text-ink/68">MilQ · modèle local · données de l&apos;usine simulée</p>
            </div>
            {msgs.length > 0 && (
              <button type="button" onClick={reset} className="border border-ink/12 px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink/80 transition hover:border-ink/36 hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#075985]">
                Nouvelle
              </button>
            )}
            <button type="button" onClick={close} aria-label="Fermer l'assistant" className="grid size-8 place-items-center text-ink/68 transition hover:bg-ink/[0.048] hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#075985]">
              <Icon name="close" size={16} />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite" aria-busy={busy}>
            {msgs.length === 0 && (
              <div className="space-y-4">
                <p className="text-[13.5px] leading-relaxed text-ink/80">
                  Posez une question sur l&apos;état des équipements, une alarme, une procédure ou les lots touchés par un incident. L&apos;assistant lit les données de l&apos;usine avant de répondre.
                </p>
                <div className="flex flex-col gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" onClick={() => void ask(s)} className="border border-ink/12 px-3 py-2 text-left text-[13px] text-ink/80 transition hover:border-[#0369a1] hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#075985]">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {msgs.filter((m) => m.text).map((m) => (
              <div key={m.id} className={`app-enter flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                <div
                  translate={m.role === "error" ? undefined : "no"}
                  dir="auto"
                  className={`max-w-[88%] whitespace-pre-wrap break-words border px-3 py-2 text-[13.5px] leading-relaxed ${
                    m.role === "user"
                      ? "border-[#0369a1]/50 bg-[#0369a1]/10 text-ink"
                      : m.role === "error"
                        ? "border-[#c4373d]/40 bg-[#c4373d]/5 text-[#b3262c]"
                        : "border-ink/[0.11] bg-ink/[0.024] text-ink/90"
                  }`}
                >
                  {m.role === "assistant" ? <Rich text={m.text} /> : m.text}
                </div>
                {m.tools && m.tools.length > 0 && (
                  <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.1em] text-ink/68">
                    Données consultées : {m.tools.map((t) => TOOL_LABEL[t] ?? t).join(" · ")}
                  </p>
                )}
              </div>
            ))}
            {busy && (
              <p className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink/68" role="status">
                <span className="app-ping relative inline-block size-1.5 bg-[#0369a1]" aria-hidden="true" />
                {msgs[msgs.length - 1]?.role === "assistant" && msgs[msgs.length - 1].text ? "Rédaction…" : "Consultation de l\u2019usine…"}
              </p>
            )}
            <div ref={end} />
          </div>

          <form onSubmit={submit} className="border-t border-ink/[0.11] p-3">
            <div className="flex items-end gap-2">
              <label htmlFor={`${titleId}-q`} className="sr-only">Votre question</label>
              <textarea
                dir="auto"
                id={`${titleId}-q`}
                ref={field}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKey}
                rows={1}
                maxLength={MAX}
                placeholder="Posez votre question sur l'usine…"
                className="max-h-28 min-h-[40px] w-full resize-none border border-ink/12 bg-ink/[0.024] px-3 py-2 text-[13.5px] text-ink outline-none transition placeholder:text-ink/55 focus:border-[#0369a1] [color-scheme:light]"
              />
              <button type="submit" disabled={busy || !input.trim()} aria-label="Envoyer la question" className="grid size-10 shrink-0 place-items-center bg-[#0369a1] text-white transition hover:bg-[#075985] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink">
                <Icon name="send" size={17} />
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-ink/68">
              Données simulées. Un lot n&apos;est jamais déclaré sûr ou contaminé : seules des analyses et le responsable qualité en décident.
            </p>
          </form>
        </section>
      )}

      {/* The bubble is the landing page's particle sphere, floating over the page */}
      <div className="chat-float fixed bottom-4 right-3 z-40 size-20 drop-shadow-[0_10px_22px_rgba(23,37,54,0.18)] sm:bottom-5 sm:right-5 sm:size-24">
        <button
          ref={bubble}
          type="button"
          onClick={() => (open ? close() : setOpen(true))}
          onMouseEnter={() => setHot(true)}
          onMouseLeave={() => setHot(false)}
          onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHot(true)}
          onBlur={() => setHot(false)}
          aria-label={open ? "Fermer l'assistant usine" : "Ouvrir l'assistant usine"}
          aria-expanded={open}
          className="group relative block size-full rounded-full focus-visible:outline-none"
        >
          <ParticleBall energy={busy ? 1 : 0} hover={hot} className="pointer-events-none absolute -inset-3" />
          <span className="pointer-events-none absolute inset-0 rounded-full ring-0 ring-ink/80 transition group-focus-visible:ring-1" />
          {open && (
            <span className="pointer-events-none absolute inset-0 grid place-items-center text-ink" aria-hidden="true">
              <Icon name="close" size={18} />
            </span>
          )}
          <span className="pointer-events-none absolute right-full top-1/2 mr-2 -translate-y-1/2 whitespace-nowrap border border-ink/12 bg-[#ffffff] px-2 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-ink/80 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
            {busy ? "Consultation…" : "Assistant usine"}
          </span>
        </button>
      </div>
    </>
  );
}

export default ChatBubble;
