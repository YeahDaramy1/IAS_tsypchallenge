import { BACKEND, forward, notConfigured, simDevice, unreachable } from "../_device";

/** POST /api/sim/telemetry → POST {API}/api/v1/twin/telemetry, authenticated as the simulation device. */
export async function POST(req: Request) {
  const dev = simDevice();
  if (!dev) return notConfigured();
  const body = await req.text();
  try {
    return await forward(
      await fetch(`${BACKEND}/api/v1/twin/telemetry`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Device-Id": dev.id, "X-Device-Key": dev.key },
        body,
        signal: AbortSignal.timeout(5000),
      }),
    );
  } catch {
    return unreachable();
  }
}
