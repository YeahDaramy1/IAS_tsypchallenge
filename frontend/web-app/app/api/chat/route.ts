import { requireUser } from "@/lib/server-session";

// Same-origin relay to the plant assistant (milq/api.py, POST /chat/flux). The assistant's address stays on the
// server (MILQ_API_URL), and only signed-in users can reach it. The answer is streamed as NDJSON events
// ({"t"} text lines, then {"fin", "outils"} — the checked answer, which replaces the text — or {"erreur"}).
// Only for a client that asks for it (Accept: application/x-ndjson); any other client (a page loaded before the
// streaming bubble, a script) gets the single JSON answer { reponse, outils } from POST /chat, as before.
const MILQ = (process.env.MILQ_API_URL ?? "http://127.0.0.1:8100").replace(/\/$/, "");
const MILQ_KEY = process.env.MILQ_API_KEY; // sent as X-API-Key when MilQ requires one
const MAX_MESSAGE = 1000;
const MAX_BODY = 8 * 1024;
const TIMEOUT_MS = 300_000; // a local model can take 2+ minutes on a laptop (tool calls + loading the model)

const fail = (message: string, status: number) => Response.json({ message }, { status });

export async function POST(req: Request) {
  const noUser = await requireUser(req);
  if (noUser) return noUser;

  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail("Requête trop volumineuse.", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("Requête illisible.", 400);
  }
  const message = typeof (body as { message?: unknown })?.message === "string" ? (body as { message: string }).message.trim() : "";
  if (!message) return fail("La question est vide.", 422);
  if (message.length > MAX_MESSAGE) return fail(`La question dépasse ${MAX_MESSAGE} caractères.`, 422);
  // Langue de la réponse choisie dans l'interface (français par défaut)
  const asked = (body as { langue?: unknown })?.langue;
  const langue = asked === "en" || asked === "tn" ? asked : "fr";

  const stream = (req.headers.get("accept") ?? "").includes("application/x-ndjson");
  let upstream: Response;
  try {
    upstream = await fetch(`${MILQ}/${stream ? "chat/flux" : "chat"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(MILQ_KEY ? { "X-API-Key": MILQ_KEY } : {}) },
      body: JSON.stringify({ message, langue }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    const timeout = e instanceof Error && e.name === "TimeoutError";
    return fail(
      timeout
        ? "L'assistant met trop de temps à répondre. Réessayez dans un instant."
        : "Le service de supervision (MilQ) ne répond pas. Est-il lancé ? (voir milq/README.md)",
      timeout ? 504 : 503,
    );
  }

  if (!upstream.ok || (stream && !upstream.body)) {
    const data = (await upstream.json().catch(() => null)) as { detail?: unknown } | null;
    const detail = typeof data?.detail === "string" ? data.detail : "Assistant indisponible.";
    return fail(detail, upstream.status === 429 || upstream.status === 503 ? upstream.status : 502);
  }
  if (stream) {
    return new Response(upstream.body, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
    });
  }
  const data = (await upstream.json().catch(() => null)) as { reponse?: unknown; outils?: unknown } | null;
  if (typeof data?.reponse !== "string") return fail("Réponse de l'assistant illisible.", 502);
  return Response.json({
    reponse: data.reponse,
    outils: Array.isArray(data.outils) ? data.outils.filter((o): o is string => typeof o === "string") : [],
  });
}
