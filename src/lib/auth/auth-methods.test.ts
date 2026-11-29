import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAuthSettings, getAuthMethods, parseAuthSettings, resetAuthMethodsCache, resolveAuthMethods } from "./auth-methods";

const config = { url: "https://abc.supabase.co/", anonKey: "sb_publishable_0123456789abcdef0123" };
const settingsBody = (over: { google?: boolean; email?: boolean; disable_signup?: boolean } = {}) => ({
  external: { google: over.google ?? false, email: over.email ?? true, github: false },
  disable_signup: over.disable_signup ?? false,
  mailer_autoconfirm: false,
});
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

afterEach(() => { resetAuthMethodsCache(); vi.unstubAllEnvs(); });

describe("parseAuthSettings", () => {
  it("reads Google, e-mail and sign-up from GoTrue's public settings", () => {
    expect(parseAuthSettings(settingsBody({ google: true }))).toEqual({ googleEnabled: true, emailEnabled: true, signUpOpen: true });
    expect(parseAuthSettings(settingsBody({ disable_signup: true }))).toEqual({ googleEnabled: false, emailEnabled: true, signUpOpen: false });
  });
  it("treats anything unexpected as unknown, never as a guess", () => {
    for (const bad of [null, "x", {}, { external: {}, disable_signup: false }, { external: { google: true }, disable_signup: false }, { external: { google: true, email: true } }, { external: { google: "yes", email: true }, disable_signup: false }]) {
      expect(parseAuthSettings(bad)).toBeNull();
    }
  });
});

describe("fetchAuthSettings", () => {
  it("calls <project>/auth/v1/settings with the PUBLIC key only", async () => {
    const f = reply(settingsBody({ google: true }));
    expect(await fetchAuthSettings({ config, fetchImpl: f })).toMatchObject({ googleEnabled: true });
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe("https://abc.supabase.co/auth/v1/settings");
    expect(init.headers).toEqual({ apikey: config.anonKey, Accept: "application/json" });
  });
  it("is unknown on HTTP errors, network errors and malformed answers", async () => {
    expect(await fetchAuthSettings({ config, fetchImpl: reply({}, 500) })).toBeNull();
    expect(await fetchAuthSettings({ config, fetchImpl: reply({ nope: 1 }) })).toBeNull();
    expect(await fetchAuthSettings({ config, fetchImpl: vi.fn(async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch })).toBeNull();
  });
});

describe("resolveAuthMethods", () => {
  it("Google appears exactly when the project enables it, whatever the build variable says", () => {
    expect(resolveAuthMethods({ googleEnabled: true, emailEnabled: true, signUpOpen: true }, [])).toMatchObject({ google: true, source: "supabase" });
    expect(resolveAuthMethods({ googleEnabled: false, emailEnabled: true, signUpOpen: true }, ["google"])).toMatchObject({ google: false, source: "supabase" });
  });
  it("closed registration or a disabled e-mail provider closes account creation", () => {
    expect(resolveAuthMethods({ googleEnabled: false, emailEnabled: true, signUpOpen: false }).signUp).toBe(false);
    expect(resolveAuthMethods({ googleEnabled: true, emailEnabled: false, signUpOpen: true })).toMatchObject({ signUp: false, emailPassword: false, google: true });
    expect(resolveAuthMethods({ googleEnabled: false, emailEnabled: true, signUpOpen: true })).toMatchObject({ signUp: true, emailPassword: true });
  });
  it("with the settings unreadable it falls back to the build variable and keeps the e-mail forms", () => {
    expect(resolveAuthMethods(null, [])).toEqual({ google: false, emailPassword: true, signUp: true, source: "fallback" });
    expect(resolveAuthMethods(null, ["google"]).google).toBe(true);
  });
});

describe("getAuthMethods (server)", () => {
  const env = () => { vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.url); vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", config.anonKey); };

  it("reads the project once per minute, not once per page view", async () => {
    env();
    const f = reply(settingsBody({ google: true }));
    vi.stubGlobal("fetch", f);
    let clock = 1_000;
    expect((await getAuthMethods(() => clock)).google).toBe(true);
    clock += 30_000;
    await getAuthMethods(() => clock);
    expect(f).toHaveBeenCalledTimes(1);
    clock += 31_000;
    await getAuthMethods(() => clock);
    expect(f).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("an unreadable project is remembered for a short time only and logged once", async () => {
    env();
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f = vi.fn(async () => { throw new TypeError("down"); });
    vi.stubGlobal("fetch", f);
    let clock = 0;
    expect((await getAuthMethods(() => clock)).source).toBe("fallback");
    await getAuthMethods(() => clock += 5_000);
    expect(f).toHaveBeenCalledTimes(1);
    await getAuthMethods(() => clock += 11_000);
    expect(f).toHaveBeenCalledTimes(2);
    expect(err).toHaveBeenCalledTimes(1);
    err.mockRestore();
    vi.unstubAllGlobals();
  });

  it("AUTH_SETTINGS_TTL_SECONDS=0 reads the project on every request", async () => {
    env();
    vi.stubEnv("AUTH_SETTINGS_TTL_SECONDS", "0");
    const f = reply(settingsBody());
    vi.stubGlobal("fetch", f);
    await getAuthMethods(() => 1);
    await getAuthMethods(() => 1);
    expect(f).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("without a valid Supabase configuration nothing is fetched", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect((await getAuthMethods()).source).toBe("fallback");
    expect(f).not.toHaveBeenCalled();
    err.mockRestore();
    vi.unstubAllGlobals();
  });
});
