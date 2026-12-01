import { BACKEND, notConfigured, simDevice } from "../_device";

/** GET /api/sim/commands → streams {API}/api/v1/sim/commands (SSE); credentials are added here, never in the URL. */
export async function GET(req: Request) {
  const dev = simDevice();
  if (!dev) return notConfigured();
  let upstream: Response;
  try {
    upstream = await fetch(`${BACKEND}/api/v1/sim/commands`, {
      headers: { Accept: "text/event-stream", "X-Device-Id": dev.id, "X-Device-Key": dev.key },
      signal: req.signal, // browser disconnects → upstream closes → API marks the simulation offline
      cache: "no-store",
    });
  } catch {
    return Response.json({ message: "API injoignable" }, { status: 502 });
  }
  if (!upstream.ok || !upstream.body) return new Response(await upstream.text(), { status: upstream.status });
  return new Response(upstream.body, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
