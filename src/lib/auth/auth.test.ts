import { describe, expect, it, vi } from "vitest";
import { resolveAdminAccess } from "./admin-access";
import { type LogRecord, configureLogging } from "@/lib/observability/logger";
import { canAccessAdmin, canSeeAdminEntry, hasPermission } from "./authorization";
import { createAuthStore } from "./auth-store";
import { readSupabaseConfig, validateSupabaseConfig } from "./config";
import { mapAuthError } from "./errors";
import { fetchMe, parseMe } from "./me";
import { safeNextPath } from "../safe-next-path";

/**
 * MOCKED tests. The Supabase client is replaced by a hand-written fake: these tests prove OUR logic (error mapping,
 * access decisions, state transitions). The auth forms' Supabase calls are covered by the browser suites (e2e/stub-supabase, e2e/real-supabase). They do NOT prove that a real Supabase project accepts the
 * calls — that needs a real project (see docs/auth.md) and is not covered here.
 */
const me = { userId: "u1", email: "a@b.co", emailVerified: true, staff: false, mfaRequired: false, mfaRecovered: false, role: null as string | null, permissions: [] as string[], customerProfileId: null,
  accountStatus: "ACTIVE" as "ACTIVE" | "SUSPENDED", profile: { displayName: null, firstName: null, lastName: null, avatarUrl: null, complete: false }, preferences: { currency: null as "HTG" | "USD" | null, locale: null as "fr" | "ht" | null }, capabilities: [] as string[] };

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwtWithRole = (role: string) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ iss: "supabase", role })}.${"s".repeat(20)}`;
const PUB = `sb_publishable_${"a1B2c3D4".repeat(3)}`;

describe("config validation (mocked env; values are never echoed)", () => {
  it("accepts https or localhost URLs with a publishable key or a legacy anon JWT", () => {
    expect(validateSupabaseConfig({ url: "https://x.supabase.co", anonKey: PUB })).toEqual({ ok: true, config: { url: "https://x.supabase.co", anonKey: PUB } });
    expect(validateSupabaseConfig({ url: "http://127.0.0.1:54321", anonKey: PUB }).ok).toBe(true);
    expect(validateSupabaseConfig({ url: "http://localhost:54321", anonKey: jwtWithRole("anon") }).ok).toBe(true);
  });
  it("reports missing, malformed and insecure values as problem codes only", () => {
    expect(validateSupabaseConfig({})).toEqual({ ok: false, problems: ["url_missing", "key_missing"] });
    expect(validateSupabaseConfig({ url: "not a url", anonKey: PUB })).toEqual({ ok: false, problems: ["url_malformed"] });
    expect(validateSupabaseConfig({ url: "ftp://x.supabase.co", anonKey: PUB })).toEqual({ ok: false, problems: ["url_malformed"] });
    expect(validateSupabaseConfig({ url: "http://evil.example", anonKey: PUB })).toEqual({ ok: false, problems: ["url_insecure"] });
    expect(validateSupabaseConfig({ url: "https://x.supabase.co", anonKey: "k" })).toEqual({ ok: false, problems: ["key_malformed"] });
    expect(validateSupabaseConfig({ url: "https://x.supabase.co", anonKey: "sb_publishable_short" })).toEqual({ ok: false, problems: ["key_malformed"] });
    expect(JSON.stringify(validateSupabaseConfig({ url: "https://x.supabase.co", anonKey: "super-secret-looking-value" }))).not.toContain("super-secret");
  });
  it("refuses anything that looks like a secret/service-role key so it can never reach a browser", () => {
    expect(validateSupabaseConfig({ url: "https://x.supabase.co", anonKey: "sb_secret_" + "x".repeat(24) })).toEqual({ ok: false, problems: ["key_is_secret"] });
    expect(validateSupabaseConfig({ url: "https://x.supabase.co", anonKey: jwtWithRole("service_role") })).toEqual({ ok: false, problems: ["key_is_secret"] });
    expect(validateSupabaseConfig({ url: "https://x.supabase.co", anonKey: jwtWithRole("authenticated") })).toEqual({ ok: false, problems: ["key_malformed"] });
  });
  it("readSupabaseConfig is null for any invalid configuration", () => {
    expect(readSupabaseConfig({ url: "https://x.supabase.co", anonKey: "k" })).toBeNull();
    expect(readSupabaseConfig({ url: "https://x.supabase.co", anonKey: PUB })).not.toBeNull();
  });
});

describe("mapAuthError", () => {
  it("maps Supabase codes, HTTP status and transport failures", () => {
    expect(mapAuthError({ code: "invalid_credentials" })).toBe("invalid_credentials");
    expect(mapAuthError({ code: "email_not_confirmed" })).toBe("email_not_confirmed");
    // "already registered" is never a screen state (privacy): the provider code is not mapped to a user-facing code
    expect(mapAuthError({ code: "user_already_exists" })).toBe("unknown");
    expect(mapAuthError({ code: "weak_password" })).toBe("weak_password");
    // a disabled provider / closed registration have their own clear messages (never the generic one)
    expect(mapAuthError({ code: "provider_disabled" })).toBe("provider_disabled");
    expect(mapAuthError({ code: "email_provider_disabled" })).toBe("provider_disabled");
    expect(mapAuthError({ code: "signup_disabled" })).toBe("signup_disabled");
    expect(mapAuthError({ code: "same_password" })).toBe("same_password");
    expect(mapAuthError({ code: "over_email_send_rate_limit" })).toBe("rate_limited");
    expect(mapAuthError({ status: 429 })).toBe("rate_limited");
    expect(mapAuthError({ code: "otp_expired" })).toBe("link_expired");
    expect(mapAuthError({ code: "refresh_token_not_found" })).toBe("session_expired");
    expect(mapAuthError({ name: "AuthSessionMissingError" })).toBe("session_expired");
    expect(mapAuthError({ name: "AuthRetryableFetchError", status: 0 })).toBe("network");
    expect(mapAuthError(new TypeError("Failed to fetch"))).toBe("network");
    expect(mapAuthError({ message: "Invalid login credentials" })).toBe("invalid_credentials");
    expect(mapAuthError({ message: "something odd" })).toBe("unknown");
    expect(mapAuthError(null)).toBe("unknown");
  });
});

describe("safeNextPath: the official Supabase UI `safe-next-path` library item (no open redirects)", () => {
  const origin = "https://shop.example";
  it("only accepts same-site relative paths", () => {
    expect(safeNextPath("/account", "/x", origin)).toBe("/account");
    expect(safeNextPath("/admin?tab=1", "/x", origin)).toBe("/admin?tab=1");
    for (const bad of ["https://evil.example", "//evil.example", "javascript:alert(1)", "/\\evil.example", "", null, undefined]) expect(safeNextPath(bad, "/x", origin)).toBe("/x");
  });
});

describe("authorization boundary", () => {
  it("only staff may access admin; permissions are denied by default", () => {
    expect(canAccessAdmin(me)).toBe(false);
    expect(canAccessAdmin({ ...me, staff: true })).toBe(true);
    expect(canAccessAdmin(null)).toBe(false);
    // the Administration LINK: team members and members who still owe the second factor; never a customer, a guest or an unknown answer
    expect(canSeeAdminEntry({ ...me, staff: true })).toBe(true);
    expect(canSeeAdminEntry({ ...me, staff: false, mfaRequired: true })).toBe(true);
    expect(canSeeAdminEntry(me)).toBe(false);
    expect(canSeeAdminEntry({ ...me, permissions: ["TEAM_MANAGE"], role: "OWNER" })).toBe(false);   // role/permissions alone grant nothing
    expect(canSeeAdminEntry(null)).toBe(false);
    expect(canSeeAdminEntry(undefined)).toBe(false);
    expect(hasPermission({ ...me, staff: true, permissions: ["x"] }, "x")).toBe(true);
    expect(hasPermission({ ...me, staff: true, permissions: [] }, "x")).toBe(false);
    expect(hasPermission({ ...me, staff: false, permissions: ["x"] }, "x")).toBe(false); // permissions never override a missing staff flag
  });
});

describe("parseMe / fetchMe (mocked fetch)", () => {
  it("rejects malformed bodies instead of trusting them", () => {
    expect(parseMe(me)).toEqual(me);
    expect(parseMe({ ...me, staff: "true" })).toBeNull();
    expect(parseMe({ ...me, mfaRequired: "yes" })).toBeNull();                                  // a malformed flag is rejected, not guessed
    expect(parseMe({ ...me, mfaRequired: true })).toMatchObject({ staff: false, mfaRequired: true });
    expect(parseMe({ ...me, staff: true, mfaRequired: true })).toMatchObject({ staff: true, mfaRequired: false }); // never both: staff wins
    const older = Object.fromEntries(Object.entries(me).filter(([k]) => k !== "mfaRequired"));   // an older API that does not send the flag
    expect(parseMe(older)).toMatchObject({ mfaRequired: false });
    expect(parseMe({ ...me, permissions: [1] })).toBeNull();
    expect(parseMe({ ...me, userId: 5 })).toBeNull();
    expect(parseMe(null)).toBeNull();
    expect(parseMe({ ...me, customerProfileId: 7 })).toBeNull();
  });
  const res = (status: number, body?: unknown) => ({ ok: status >= 200 && status < 300, status, headers: new Headers(), json: async () => body }) as Response;
  it("sends the bearer token and maps outcomes: ok / 401 / everything else = unreachable", async () => {
    const fetchImpl = vi.fn(async () => res(200, me));
    expect(await fetchMe({ apiBaseUrl: "http://api/", accessToken: "tok", fetchImpl: fetchImpl as unknown as typeof fetch })).toEqual({ kind: "ok", me });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://api/api/v1/me");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(await fetchMe({ apiBaseUrl: "http://api", accessToken: "t", fetchImpl: (async () => res(401)) as unknown as typeof fetch })).toEqual({ kind: "unauthorized" });
    expect(await fetchMe({ apiBaseUrl: "http://api", accessToken: "t", fetchImpl: (async () => res(500)) as unknown as typeof fetch })).toEqual({ kind: "unreachable" });
    expect(await fetchMe({ apiBaseUrl: "http://api", accessToken: "t", fetchImpl: (async () => { throw new Error("down"); }) as unknown as typeof fetch })).toEqual({ kind: "unreachable" });
    expect(await fetchMe({ apiBaseUrl: "http://api", accessToken: "t", fetchImpl: (async () => res(200, { staff: true })) as unknown as typeof fetch })).toEqual({ kind: "unreachable" });
    expect(await fetchMe({ apiBaseUrl: undefined, accessToken: "t" })).toEqual({ kind: "unreachable" });
  });
  it("sends the page's correlation id to the API and logs WHY the API was unreachable (no token, no body)", async () => {
    const records: LogRecord[] = [];
    const restore = configureLogging({ debug: true, sink: (r) => records.push(r) });
    try {
      const fetchImpl = vi.fn(async () => ({ ok: false, status: 502, headers: new Headers({ "x-correlation-id": "srv-id-12345" }), json: async () => ({}) }) as unknown as Response);
      expect(await fetchMe({ apiBaseUrl: "http://api:8080", accessToken: "secret-token-value", correlationId: "page-corr-1234", fetchImpl: fetchImpl as unknown as typeof fetch })).toEqual({ kind: "unreachable" });
      const init = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
      expect((init[1].headers as Record<string, string>)["X-Correlation-Id"]).toBe("page-corr-1234");
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ level: "error", event: "server.api.me_unreachable", fields: { status: 502, code: "http_502", cid: "srv-id-12345", path: "/api/v1/me", origin: "http://api:8080" } });
      expect(JSON.stringify(records)).not.toContain("secret-token-value");
      records.length = 0;
      await fetchMe({ apiBaseUrl: "http://api", accessToken: "t", fetchImpl: (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch });
      expect(records[0]).toMatchObject({ event: "server.api.me_unreachable", fields: { code: "network_error" } });
      records.length = 0;
      await fetchMe({ apiBaseUrl: undefined, accessToken: "t" });
      expect(records[0]).toMatchObject({ level: "error", fields: { code: "api_not_configured" } });
    } finally { restore(); }
  });
});

describe("resolveAdminAccess (default deny, mocked dependencies)", () => {
  const base = { configured: true, getVerifiedUser: async () => ({ id: "u1", email: "a@b.co" }), getAccessToken: async () => "tok", fetchMe: async () => ({ kind: "ok" as const, me: { ...me, staff: true } }) };
  it("allows only a verified session whose backend profile is staff for the same user", async () => {
    expect((await resolveAdminAccess(base)).state).toBe("allowed");
  });
  it("denies in every other situation", async () => {
    expect((await resolveAdminAccess({ ...base, configured: false })).state).toBe("not_configured");
    expect((await resolveAdminAccess({ ...base, getVerifiedUser: async () => null })).state).toBe("unauthenticated");
    // a cookie that no longer verifies means the session expired or was revoked, not "never signed in"
    expect((await resolveAdminAccess({ ...base, getVerifiedUser: async () => null, hadSession: () => true })).state).toBe("session_invalid");
    expect((await resolveAdminAccess({ ...base, getVerifiedUser: async () => null, hadSession: () => false })).state).toBe("unauthenticated");
    expect((await resolveAdminAccess({ ...base, getAccessToken: async () => null })).state).toBe("session_invalid");
    expect((await resolveAdminAccess({ ...base, fetchMe: async () => ({ kind: "unauthorized" as const }) })).state).toBe("session_invalid");
    expect((await resolveAdminAccess({ ...base, fetchMe: async () => ({ kind: "unreachable" as const }) })).state).toBe("backend_unreachable");
    expect(await resolveAdminAccess({ ...base, fetchMe: async () => ({ kind: "ok" as const, me }) })).toEqual({ state: "forbidden", email: "a@b.co", userId: "u1" }); // a customer: told their own account id, nothing else
    expect((await resolveAdminAccess({ ...base, fetchMe: async () => ({ kind: "ok" as const, me: { ...me, staff: true, userId: "someone-else" } }) })).state).toBe("session_invalid");
  });
  it("an active team member whose session lacks the second factor sees only the verification step, never the administration", async () => {
    const needsMfa = { ...me, staff: false, mfaRequired: true };
    const access = await resolveAdminAccess({ ...base, fetchMe: async () => ({ kind: "ok" as const, me: needsMfa }) });
    expect(access.state).toBe("mfa_required");
    // a customer is never sent to the verification step: that would reveal that the account is a team member's
    expect((await resolveAdminAccess({ ...base, fetchMe: async () => ({ kind: "ok" as const, me }) })).state).toBe("forbidden");
    // staff:true always wins, and an inconsistent answer (staff and mfaRequired together) is treated as plain staff by the API contract
    expect((await resolveAdminAccess({ ...base, fetchMe: async () => ({ kind: "ok" as const, me: { ...me, staff: true, mfaRequired: false } }) })).state).toBe("allowed");
  });
  it("a staff member whose BUILD has no public API address gets an explanation, not an administration whose every screen fails", async () => {
    expect((await resolveAdminAccess({ ...base, browserApiConfigured: false })).state).toBe("browser_api_missing");
    expect((await resolveAdminAccess({ ...base, browserApiConfigured: true })).state).toBe("allowed");
    // it never helps anyone else: a customer is still plainly forbidden, a signed-out visitor still goes to sign in
    expect((await resolveAdminAccess({ ...base, browserApiConfigured: false, fetchMe: async () => ({ kind: "ok" as const, me }) })).state).toBe("forbidden");
    expect((await resolveAdminAccess({ ...base, browserApiConfigured: false, getVerifiedUser: async () => null })).state).toBe("unauthenticated");
  });
  it("does not even ask the backend when there is no verified user", async () => {
    const fetchMe_ = vi.fn();
    await resolveAdminAccess({ ...base, getVerifiedUser: async () => null, fetchMe: fetchMe_ });
    expect(fetchMe_).not.toHaveBeenCalled();
  });
});

type Listener = (event: string, session: { user: { id: string; email: string; email_confirmed_at: string | null; user_metadata: Record<string, unknown> } } | null) => void;
const user = { id: "u1", email: "a@b.co", email_confirmed_at: "2026-01-01", user_metadata: { first_name: "Ana" } };
function fakeClient(over: Partial<Record<string, unknown>> = {}) {
  let listener: Listener | undefined;
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: { access_token: "t", user } } })),
    getUser: vi.fn(async () => ({ data: { user }, error: null })),
    onAuthStateChange: vi.fn((cb: Listener) => { listener = cb; return { data: { subscription: { unsubscribe() {} } } }; }),
    signOut: vi.fn(async () => ({ error: null })),
    signInWithPassword: vi.fn(async () => ({ data: {}, error: null })),
    signUp: vi.fn(async () => ({ data: { user: { identities: [{}] }, session: null }, error: null })),
    resend: vi.fn(async () => ({ error: null })),
    resetPasswordForEmail: vi.fn(async () => ({ error: null })),
    updateUser: vi.fn(async () => ({ error: null })),
    ...over,
  };
  return { client: { auth } as never, auth, emit: (e: string, s: Parameters<Listener>[1]) => listener?.(e, s) };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("auth store: signed in only after Supabase confirms (mocked client)", () => {
  it("starts loading, never signed_in before getUser() succeeds", async () => {
    let resolveUser!: (v: unknown) => void;
    const f = fakeClient({ getUser: vi.fn(() => new Promise((r) => { resolveUser = r; })) });
    const store = createAuthStore(() => f.client);
    expect(store.getSnapshot().status).toBe("loading");
    store.subscribe(() => undefined);
    await flush();
    expect(store.getSnapshot().status).toBe("loading"); // session cookie present but not yet verified
    resolveUser({ data: { user }, error: null });
    await flush();
    expect(store.getSnapshot()).toMatchObject({ status: "signed_in", user: { id: "u1", email: "a@b.co", emailVerified: true, firstName: "Ana" } });
  });
  it("is signed_out without a session, when verification fails, and after a SIGNED_OUT event (revocation / other tab)", async () => {
    const none = fakeClient({ getSession: vi.fn(async () => ({ data: { session: null } })) });
    const s1 = createAuthStore(() => none.client); s1.subscribe(() => undefined); await flush();
    expect(s1.getSnapshot().status).toBe("signed_out");
    expect(none.auth.getUser).not.toHaveBeenCalled();

    const revoked = fakeClient({ getUser: vi.fn(async () => ({ data: { user: null }, error: { code: "session_not_found" } })) });
    const s2 = createAuthStore(() => revoked.client); s2.subscribe(() => undefined); await flush();
    expect(s2.getSnapshot().status).toBe("signed_out");

    const live = fakeClient();
    const s3 = createAuthStore(() => live.client); s3.subscribe(() => undefined); await flush();
    expect(s3.getSnapshot().status).toBe("signed_in");
    live.emit("SIGNED_OUT", null);
    expect(s3.getSnapshot().status).toBe("signed_out");
  });
  it("is signed_out (not simulated) when authentication is not configured", async () => {
    const s = createAuthStore(() => null); s.subscribe(() => undefined);
    expect(s.getSnapshot().status).toBe("signed_out");
    expect(await s.signOut()).toBe(false);
  });
  it("signOut() ends the Supabase session first and only then updates the UI; a failure keeps the user signed in", async () => {
    const f = fakeClient();
    const s = createAuthStore(() => f.client); s.subscribe(() => undefined); await flush();
    expect(await s.signOut()).toBe(true);
    expect(f.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(s.getSnapshot().status).toBe("signed_out");
    const bad = fakeClient({ signOut: vi.fn(async () => ({ error: { code: "x" } })) });
    const s2 = createAuthStore(() => bad.client); s2.subscribe(() => undefined); await flush();
    expect(await s2.signOut()).toBe(false);
    expect(s2.getSnapshot().status).toBe("signed_in");
  });
});

describe("Supabase key env names (mocked env)", () => {
  it("accepts the publishable key or the legacy anon key, publishable first", async () => {
    const { vi: v } = await import("vitest");
    v.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    v.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", jwtWithRole("anon"));
    v.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const { getSupabaseConfig } = await import("./config");
    expect(getSupabaseConfig()?.anonKey).toBe(jwtWithRole("anon"));
    v.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", PUB);
    expect(getSupabaseConfig()?.anonKey).toBe(PUB);
    v.unstubAllEnvs();
  });
});
