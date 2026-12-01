// Server-only: the simulation's device credentials never reach the browser.
// Imported only by the /api/sim/* route handlers, which relay the 3D twin's calls to the NestJS API.
if (typeof window !== "undefined") throw new Error("app/api/sim/_device.ts is server-only");

export const BACKEND = (process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");

const DEV = process.env.NODE_ENV !== "production";

/** SIM_DEVICE_ID / SIM_DEVICE_KEY (server env). Dev defaults match the API's dev registry; none in production. */
export function simDevice(): { id: string; key: string } | null {
  const id = process.env.SIM_DEVICE_ID || (DEV ? "sim-3d" : "");
  const key = process.env.SIM_DEVICE_KEY || (DEV ? "dev-sim-key" : "");
  return id && key ? { id, key } : null;
}

export const notConfigured = () =>
  Response.json({ message: "Relais de simulation non configuré : SIM_DEVICE_ID et SIM_DEVICE_KEY manquants côté serveur" }, { status: 500 });

/** Forwards an upstream answer (status + body) to the browser. */
export async function forward(res: Response): Promise<Response> {
  return new Response(await res.text(), {
    status: res.status,
    headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" },
  });
}

export const unreachable = () => Response.json({ message: "API injoignable" }, { status: 502 });
