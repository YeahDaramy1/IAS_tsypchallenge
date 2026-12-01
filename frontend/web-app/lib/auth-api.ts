const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Unable to reach the server. Please try again.", 0);
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // NestJS renvoie `message` en string ou en tableau (class-validator)
    const raw = data?.message;
    const message = Array.isArray(raw)
      ? raw.join(", ")
      : (raw ?? "Something went wrong. Please try again.");
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export type LoginPayload = { email: string; password: string; remember: boolean };
export type SignupRole = "technicien" | "controle_qualite";
export type RegisterPayload = { fullName: string; email: string; password: string; role: SignupRole };

// TODO(backend): ces routes doivent exister côté NestJS (backend/api)
export const login = (payload: LoginPayload) => post("/auth/login", payload);
export const register = (payload: RegisterPayload) => post("/auth/register", payload);

export type SessionUser = {
  id: string;
  fullName: string;
  email: string;
  role: SignupRole | "admin";
  createdAt: string;
};

/** Current user from the session cookie: the user, null when signed out, or "offline" when the API is unreachable. */
export async function me(): Promise<SessionUser | null | "offline"> {
  try {
    const res = await fetch(`${API_URL}/auth/me`, { credentials: "include", cache: "no-store" });
    if (!res.ok) return "offline";
    return ((await res.json()) as { user: SessionUser | null }).user;
  } catch {
    return "offline";
  }
}

export async function logout(): Promise<void> {
  await fetch(`${API_URL}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => undefined);
}
