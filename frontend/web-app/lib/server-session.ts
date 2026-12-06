// Server-only helper for route handlers: is the caller a signed-in user of the platform API?
// The session cookie is host-scoped, so the browser sends it to the web app as well as to the API.
if (typeof window !== "undefined") throw new Error("lib/server-session.ts is server-only");

const API = (process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");
const SESSION_COOKIE = "milkscan_session";
const seen = new Map<string, number>(); // cookie → valid until (ms): spares the API one call per message

/** null = signed in; otherwise the Response to send back (401, or 502 when the API cannot be reached). */
export async function requireUser(req: Request): Promise<Response | null> {
  const token = (req.headers.get("cookie") ?? "")
    .split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${SESSION_COOKIE}=`));
  const denied = Response.json({ message: "Connexion requise pour utiliser l'assistant." }, { status: 401 });
  if (!token) return denied;
  const now = Date.now();
  if ((seen.get(token) ?? 0) > now) return null;
  try {
    const r = await fetch(`${API}/auth/me`, { headers: { Cookie: token }, cache: "no-store", signal: AbortSignal.timeout(3000) });
    const user = r.ok ? ((await r.json()) as { user: unknown }).user : null;
    if (!user) {
      seen.delete(token);
      return denied;
    }
  } catch {
    return Response.json({ message: "API de la plateforme injoignable." }, { status: 502 });
  }
  if (seen.size > 1000) seen.clear();
  seen.set(token, now + 5000);
  return null;
}
