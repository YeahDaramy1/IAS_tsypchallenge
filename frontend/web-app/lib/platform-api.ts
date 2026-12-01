/** Read/write helpers for the platform API (backend/api/src/platform). */
export const API_V1 = `${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "")}/api/v1`;

export interface Asset {
  tag: string;
  name: string;
  type: string;
  zone: string;
  members: string[];
  flowsTo: string[];
}

export async function apiGet<T>(path: string): Promise<T> {
  const r = await fetch(`${API_V1}${path}`, { cache: "no-store", credentials: "include" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${API_V1}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = (await r.json().catch(() => null)) as (T & { message?: string | string[] }) | null;
  if (!r.ok) {
    const m = data?.message;
    throw new Error(Array.isArray(m) ? m.join(" · ") : (m ?? `HTTP ${r.status}`));
  }
  return data as T;
}

let assetsCache: Promise<Asset[]> | null = null;
export const loadAssets = () => (assetsCache ??= apiGet<{ assets: Asset[] }>("/assets").then((d) => d.assets));
