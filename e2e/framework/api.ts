/* eslint-disable @typescript-eslint/no-explicit-any -- the API's JSON answers are inspected dynamically by the assertions; their shapes are checked by testing/contract */
import { randomUUID } from "node:crypto";
import { env } from "./env";

/** Direct HTTP access to the API under test, for SETUP and VERIFICATION only (the journey itself goes through the browser). */
export type ApiResult<T = any> = { status: number; json: T };

export async function signInPassword(email: string, password: string): Promise<string> {
  const r = await fetch(`${env.supabase}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.publicKey, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (r.status !== 200) throw new Error(`sign-in of the test identity failed (${r.status})`);
  return (await r.json()).access_token;
}

export async function api<T = any>(path: string, init: { method?: string; token?: string; body?: unknown; idempotent?: boolean } = {}): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.idempotent) headers["Idempotency-Key"] = randomUUID();
  const r = await fetch(`${env.api}/api/v1${path}`, { method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : (null as T) };
}

/** A staff session for setup and verification. `/me` first: the API synchronizes the staff membership from the token on sign-in, as the web app does. */
export async function staffSession() {
  const token = await signInPassword(env.staffEmail, env.staffPassword);
  await api("/me", { token });
  return {
    token,
    get: <T = any>(path: string) => api<T>(path, { token }),
    send: <T = any>(method: string, path: string, body?: unknown, idempotent = false) => api<T>(path, { method, token, body, idempotent }),
  };
}
export type StaffSession = Awaited<ReturnType<typeof staffSession>>;
