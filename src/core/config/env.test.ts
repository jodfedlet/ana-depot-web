import { afterEach, describe, expect, it, vi } from "vitest";
import { appEnv, originList, parseApiOrigin, readEnv, validateApiOrigin } from "./env";

afterEach(() => vi.unstubAllEnvs());

describe("VITE_API_BASE_URL validation (the one Spring Boot origin, no fallback)", () => {
  const prod = { production: true };
  it("accepts an https origin and normalizes it (no trailing slash)", () => {
    expect(validateApiOrigin("https://api.example.com/", prod)).toEqual({ ok: true, origin: "https://api.example.com" });
    expect(validateApiOrigin("  https://api.example.com:8443 ", prod)).toEqual({ ok: true, origin: "https://api.example.com:8443" });
  });
  it.each([
    [undefined, "api_origin_missing"],
    ["", "api_origin_missing"],
    ["api.example.com", "api_origin_malformed"],
    ["/api", "api_origin_malformed"],
    ["https://api.example.com/api/v1", "api_origin_not_origin"],
    ["https://api.example.com?x=1", "api_origin_not_origin"],
    ["https://user:pw@api.example.com", "api_origin_not_origin"],
    ["ftp://api.example.com", "api_origin_not_origin"],
    ["http://api.example.com", "api_origin_insecure"],
  ])("refuses %j in production (%s)", (value, code) => {
    const r = validateApiOrigin(value, prod);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problem.code).toBe(code);
  });
  it("allows plain http only outside production, or for loopback when explicitly allowed", () => {
    expect(validateApiOrigin("http://127.0.0.1:8080", { production: false }).ok).toBe(true);
    expect(validateApiOrigin("http://127.0.0.1:8080", prod).ok).toBe(false);
    expect(validateApiOrigin("http://127.0.0.1:8080", { ...prod, allowLoopbackHttp: true }).ok).toBe(true);
    expect(validateApiOrigin("http://api.internal:8080", { ...prod, allowLoopbackHttp: true }).ok).toBe(false);
  });
  it("refuses the storefront's own origin: the static site has no API and never proxies one", () => {
    const r = validateApiOrigin("https://dev.anadepot.com", { ...prod, siteOrigin: "https://dev.anadepot.com/" });
    expect(r.ok ? null : r.problem.code).toBe("api_origin_is_site");
  });
  it("parseApiOrigin keeps origins only", () => {
    expect(parseApiOrigin("https://a.example/")).toBe("https://a.example");
    expect(parseApiOrigin("https://a.example/x")).toBeUndefined();
    expect(parseApiOrigin(null)).toBeUndefined();
  });
});

describe("readEnv / appEnv", () => {
  it("exposes the validated origin or the problem, never both", () => {
    const ok = readEnv({ VITE_API_BASE_URL: "https://api.example.com", PROD: true, MODE: "production" });
    expect(ok.apiBaseUrl).toBe("https://api.example.com");
    expect(ok.apiProblem).toBeNull();
    const bad = readEnv({ VITE_API_BASE_URL: "http://api.example.com", PROD: true, MODE: "production" });
    expect(bad.apiBaseUrl).toBeUndefined();
    expect(bad.apiProblem?.code).toBe("api_origin_insecure");
  });
  it("prefers the publishable key over the legacy anon key", () => {
    expect(readEnv({ VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", VITE_SUPABASE_ANON_KEY: "legacy" }).supabaseKey).toBe("sb_publishable_x");
    expect(readEnv({ VITE_SUPABASE_ANON_KEY: "legacy" }).supabaseKey).toBe("legacy");
  });
  it("development means the Vite dev server only (not the test runner, not a production build)", () => {
    expect(readEnv({ MODE: "development", DEV: true }).development).toBe(true);
    expect(readEnv({ MODE: "test", DEV: true }).development).toBe(false);
    expect(readEnv({ MODE: "production", PROD: true }).development).toBe(false);
  });
  it("reads import.meta.env on every call (no stale cache)", () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://one.example");
    expect(appEnv().apiBaseUrl).toBe("https://one.example");
    vi.stubEnv("VITE_API_BASE_URL", "https://two.example");
    expect(appEnv().apiBaseUrl).toBe("https://two.example");
  });
  it("originList keeps valid http(s) origins once", () => {
    expect(originList("https://img.example/x, https://img.example, javascript:alert(1), ,http://cdn.example:81/")).toEqual(["https://img.example", "http://cdn.example:81"]);
  });
});
