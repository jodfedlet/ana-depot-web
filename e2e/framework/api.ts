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

/**
 * A NEW, confirmed customer identity on the LOCAL Supabase stack (no staff row: an ordinary customer). Created through GoTrue's admin endpoint with the local stack's own
 * secret key, exactly as e2e/stack/local-supabase.sh creates the staff identity; refused for any non-loopback Supabase. No app_metadata role is set.
 */
export async function newCustomer(): Promise<{ email: string; password: string }> {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(env.supabase)) throw new Error("newCustomer() only runs against the local Supabase stack");
  if (!env.localSecretKey) throw new Error("E2E_SUPABASE_SECRET_KEY (local stack) is not set");
  const email = `e2e-customer-${randomUUID().slice(0, 8)}@ana-depot.test`;
  const password = `Cust-${randomUUID()}`;
  const r = await fetch(`${env.supabase}/auth/v1/admin/users`, { method: "POST", headers: { apikey: env.localSecretKey, Authorization: `Bearer ${env.localSecretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }) });
  if (r.status !== 200) throw new Error(`could not create the test customer (${r.status})`);
  return { email, password };
}
