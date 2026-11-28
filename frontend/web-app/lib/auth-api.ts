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
export type RegisterPayload = { fullName: string; email: string; password: string };

// TODO(backend): ces routes doivent exister côté NestJS (backend/api)
export const login = (payload: LoginPayload) => post("/auth/login", payload);
export const register = (payload: RegisterPayload) => post("/auth/register", payload);
