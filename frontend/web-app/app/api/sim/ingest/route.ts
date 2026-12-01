import { BACKEND, forward, notConfigured, simDevice, unreachable } from "../_device";

/**
 * POST /api/sim/ingest → POST {API}/api/v1/ingest, authenticated as the simulation device.
 * Only the twin's own records are relayed: source simulation_3d, the configured deviceId, type simulation_status.
 */
export async function POST(req: Request) {
  const dev = simDevice();
  if (!dev) return notConfigured();
  const body: unknown = await req.json().catch(() => null);
  const r = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  if (!r || r.source !== "simulation_3d" || r.deviceId !== dev.id || r.type !== "simulation_status")
    return Response.json({ message: "Relais limité aux accusés de la simulation (source simulation_3d, type simulation_status)" }, { status: 403 });
  try {
    return await forward(
      await fetch(`${BACKEND}/api/v1/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Device-Id": dev.id, "X-Device-Key": dev.key },
        body: JSON.stringify(r),
        signal: AbortSignal.timeout(5000),
      }),
    );
  } catch {
    return unreachable();
  }
}
