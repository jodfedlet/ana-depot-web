import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAuthSettings, getAuthMethods, parseAuthSettings, resetAuthMethodsCache, resolveAuthMethods } from "./auth-methods";

const config = { url: "https://abc.supabase.co/", anonKey: "sb_publishable_0123456789abcdef0123" };
const settingsBody = (over: { google?: boolean; email?: boolean; disable_signup?: boolean; on?: string[] } = {}) => ({
  external: { google: over.google ?? false, email: over.email ?? true, github: false, phone: false, anonymous_users: false, apple: false, ...Object.fromEntries((over.on ?? []).map((p) => [p, true])) },
  disable_signup: over.disable_signup ?? false,
  mailer_autoconfirm: false,
});
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

afterEach(() => { resetAuthMethodsCache(); vi.unstubAllEnvs(); });

describe("parseAuthSettings", () => {
  it("reads the enabled OAuth providers (any of them), the e-mail switch and sign-up from GoTrue's public settings", () => {
    expect(parseAuthSettings(settingsBody({ google: true }))).toEqual({ enabledProviders: ["google"], emailEnabled: true, signUpOpen: true });
    expect(parseAuthSettings(settingsBody({ disable_signup: true }))).toEqual({ enabledProviders: [], emailEnabled: true, signUpOpen: false });
    expect(parseAuthSettings(settingsBody({ google: true, on: ["github", "azure", "facebook", "apple"] }))?.enabledProviders).toEqual(["google", "apple", "facebook", "azure", "github"]);
  });
  it("non-provider switches and providers this SDK cannot start never become buttons", () => {
    const body = { external: { email: true, phone: true, anonymous_users: true, google: false, snapchat: true, saml_enabled: true, "custom:x": true }, disable_signup: false };
    expect(parseAuthSettings(body)?.enabledProviders).toEqual([]);
  });
  it("treats anything unexpected as unknown, never as a guess", () => {
    for (const bad of [null, "x", {}, { external: {}, disable_signup: false }, { external: { google: true }, disable_signup: false }, { external: { google: true, email: true } }, { external: { google: true, email: "yes" }, disable_signup: false }]) {
      expect(parseAuthSettings(bad)).toBeNull();
    }
  });
});

describe("fetchAuthSettings", () => {
  it("calls <project>/auth/v1/settings with the PUBLIC key only", async () => {
    const f = reply(settingsBody({ google: true }));
    expect(await fetchAuthSettings({ config, fetchImpl: f })).toMatchObject({ enabledProviders: ["google"] });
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
  const settings = (enabledProviders: string[], over: Partial<{ emailEnabled: boolean; signUpOpen: boolean }> = {}) => ({ enabledProviders: enabledProviders as never[], emailEnabled: true, signUpOpen: true, ...over });
  it("no list: every provider enabled in Supabase is offered (adding one in the dashboard is enough)", () => {
    expect(resolveAuthMethods(settings(["google"]), []).providers).toEqual(["google"]);
    expect(resolveAuthMethods(settings(["google", "apple", "github"]), []).providers).toEqual(["google", "apple", "github"]);
    expect(resolveAuthMethods(settings([]), [])).toMatchObject({ providers: [], source: "supabase" });
  });
  it("the owner's list is an allow-list in the owner's order, and a provider Supabase does not report as enabled is never offered", () => {
    expect(resolveAuthMethods(settings(["google", "apple", "github"]), ["github", "google"]).providers).toEqual(["github", "google"]);
    expect(resolveAuthMethods(settings(["google"]), ["google", "apple", "facebook"]).providers).toEqual(["google"]);
  });
  it("closed registration or a disabled e-mail provider closes e-mail account creation; OAuth sign-up follows only the project's sign-up switch", () => {
    expect(resolveAuthMethods(settings([], { signUpOpen: false }), [])).toMatchObject({ signUp: false, signUpOpen: false });
    expect(resolveAuthMethods(settings(["google"], { emailEnabled: false }), [])).toMatchObject({ signUp: false, signUpOpen: true, emailPassword: false, providers: ["google"] });
    expect(resolveAuthMethods(settings([]), [])).toMatchObject({ signUp: true, emailPassword: true });
  });
  it("the list changes with the configuration alone (same code, other input)", () => {
    expect(resolveAuthMethods(settings(["google", "apple", "facebook"]), ["google"]).providers).toEqual(["google"]);
    expect(resolveAuthMethods(settings(["google", "apple", "facebook"]), ["google", "apple", "facebook"]).providers).toEqual(["google", "apple", "facebook"]);
  });
  it("with the settings unreadable the owner's list is shown as written and the e-mail forms stay", () => {
    expect(resolveAuthMethods(null, [])).toEqual({ providers: [], emailPassword: true, signUp: true, signUpOpen: true, source: "fallback" });
    expect(resolveAuthMethods(null, ["google", "apple"]).providers).toEqual(["google", "apple"]);
  });
});

describe("getAuthMethods (server)", () => {
  const env = () => { vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.url); vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", config.anonKey); };

  it("reads the project once per minute, not once per page view", async () => {
    env();
    const f = reply(settingsBody({ google: true }));
    vi.stubGlobal("fetch", f);
    let clock = 1_000;
    expect((await getAuthMethods(() => clock)).providers).toEqual(["google"]);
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

  it("identifiers in NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS that cannot be started are ignored and reported once", async () => {
    env();
    vi.stubEnv("NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS", "Google, nope ,microsoft");
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", reply(settingsBody({ google: true, on: ["azure"] })));
    expect((await getAuthMethods(() => 1)).providers).toEqual(["google", "azure"]);
    await getAuthMethods(() => 2);
    expect(err.mock.calls.filter((c) => String(c[0]).includes("NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS"))).toHaveLength(1);
    expect(String(err.mock.calls[0][0])).toContain("nope");
    err.mockRestore();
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
