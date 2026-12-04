import { describe, expect, it } from "vitest";
import { assetOriginsOf, buildCsp, originOf } from "./csp";
import { PRIVATE_PAGE_SOURCES, securityHeaders, securityWarnings } from "./headers";

const base = { supabaseUrl: "https://abc.supabase.co/", assetOrigins: "https://img.example.com, https://cdn.example.com/x" };
const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("originOf", () => {
  it("keeps only scheme://host[:port]", () => {
    expect(originOf("https://abc.supabase.co/auth/v1?x=1")).toBe("https://abc.supabase.co");
    expect(originOf("http://127.0.0.1:8080/x")).toBe("http://127.0.0.1:8080");
  });
  it("rejects anything that is not an http(s) URL", () => {
    for (const v of ["", undefined, "javascript:alert(1)", "data:text/html,x", "not a url", "ftp://x.test"]) expect(originOf(v)).toBeNull();
  });
  it("parses a list of asset origins, dropping junk and duplicates", () => {
    expect(assetOriginsOf("https://a.test, junk, https://a.test/path,*")).toEqual(["https://a.test"]);
  });
});

describe("buildCsp", () => {
  const csp = buildCsp(base);
  it("allows only the configured origins to be connected to (the asset origins too: the service worker fetches images)", () => {
    expect(directive(csp, "connect-src")).toBe("connect-src 'self' https://abc.supabase.co https://img.example.com https://cdn.example.com");
  });
  it("never opens connect-src wider than the configured origins, even without asset origins", () => {
    expect(directive(buildCsp({ ...base, assetOrigins: undefined }), "connect-src")).toBe("connect-src 'self' https://abc.supabase.co");
  });
  it("allows only the configured API origin in connect-src, not its path", () => {
    const csp = buildCsp({ ...base, apiUrl: "https://api.dev.example.com/api/v1" });
    expect(directive(csp, "connect-src")).toContain("https://api.dev.example.com");
    expect(directive(csp, "connect-src")).not.toContain("/api/v1");
    expect(directive(csp, "connect-src")).not.toContain("*");
  });
  it("allows images from the asset origins, data and blob only", () => {
    expect(directive(csp, "img-src")).toBe("img-src 'self' data: blob: https://img.example.com https://cdn.example.com");
  });
  it("closes the dangerous directives", () => {
    expect(directive(csp, "frame-src")).toBe("frame-src blob:"); // the PDF receipt preview only: no origin, no 'self', no data:
    for (const other of csp.split("; ").filter((d) => !/^(frame-src|img-src) /.test(d))) expect(other).not.toContain("blob:");
    for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "worker-src 'self'", "manifest-src 'self'", "default-src 'self'"]) expect(csp).toContain(d);
  });
  it("never has a wildcard source or eval in production", () => {
    expect(csp).not.toMatch(/(^|[\s;])\*([\s;]|$)/);
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("ws:");
  });
  it("only development gets eval, websockets and loopback images", () => {
    const dev = buildCsp({ ...base, development: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(directive(dev, "connect-src")).toContain("ws:");
    expect(directive(dev, "img-src")).toContain("http://127.0.0.1:*");
  });
  it("falls back to https: images in production when no asset origin is configured", () => {
    expect(directive(buildCsp({ ...base, assetOrigins: "" }), "img-src")).toBe("img-src 'self' data: blob: https:");
  });
  it("upgrades insecure requests only for an HTTPS-only deployment", () => {
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(buildCsp({ ...base, httpsOnly: true })).toContain("upgrade-insecure-requests");
  });
  it("ignores a configured value that is not an http(s) URL (no injection through env)", () => {
    const evil = buildCsp({ supabaseUrl: "https://ok.test; script-src *", assetOrigins: "https://x.test; default-src *" });
    expect(evil.split(";").length).toBe(buildCsp({}).split(";").length);
    expect(evil).not.toContain("script-src *");
  });
});

describe("securityHeaders", () => {
  const rule = (env: Record<string, string | undefined>, source = "/:path*") => securityHeaders(env, false).find((r) => r.source === source)!;
  const all = (env: Record<string, string | undefined>) => Object.fromEntries(rule(env).headers.map((h) => [h.key, h.value]));
  it("sets the baseline headers on every path", () => {
    const h = all(base as never);
    expect(rule({}).source).toBe("/:path*");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["X-Frame-Options"]).toBeUndefined();
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(h["Permissions-Policy"]).toContain("camera=()");
    expect(h["Content-Security-Policy"]).toBeTruthy();
  });
  it("HSTS only when the deployment is HTTPS-only", () => {
    expect(all({})["Strict-Transport-Security"]).toBeUndefined();
    expect(all({ SECURITY_HTTPS_ONLY: "true" })["Strict-Transport-Security"]).toContain("max-age=63072000");
  });
  it("report-only mode renames the header instead of adding a second policy", () => {
    const h = all({ SECURITY_CSP_REPORT_ONLY: "1" });
    expect(h["Content-Security-Policy"]).toBeUndefined();
    expect(h["Content-Security-Policy-Report-Only"]).toBeTruthy();
  });
  it("embed routes can be framed only by self and configured origins", () => {
    const embed = rule({}, "/:locale(fr|ht)/embed/:path*");
    expect(embed.headers.find((h) => h.key === "X-Frame-Options")).toBeUndefined();
    expect(embed.headers.find((h) => h.key === "Content-Security-Policy")?.value).toContain("frame-ancestors 'self'");
    const opened = rule({ EMBED_ALLOWED_ORIGINS: "https://partner.example" }, "/:locale(fr|ht)/embed/:path*");
    expect(opened.headers.find((h) => h.key === "Content-Security-Policy")?.value).toContain("frame-ancestors 'self' https://partner.example");
    expect(opened.headers.find((h) => h.key === "Content-Security-Policy")?.value).not.toContain("javascript:");
  });
  it("private pages are never cached", () => {
    const rules = securityHeaders({}, false).filter((r) => r.headers.some((h) => h.key === "Cache-Control"));
    expect(rules.map((r) => r.source)).toEqual(PRIVATE_PAGE_SOURCES);
    for (const r of rules) expect(r.headers).toEqual([{ key: "Cache-Control", value: "private, no-store" }]);
    expect(PRIVATE_PAGE_SOURCES.join(" ")).toMatch(/admin.*account.*auth.*reservations.*payment/);
  });
  it("warns in production when no asset origin is configured", () => {
    const configured = { NODE_ENV: "production", NEXT_PUBLIC_UPLOAD_ORIGINS: "https://u.test" }; // the upload origin has its own warning (below)
    expect(securityWarnings(configured)).toHaveLength(1);
    expect(securityWarnings({ ...configured, NEXT_PUBLIC_ASSET_ORIGINS: "https://i.test" })).toHaveLength(0);
  });
});

describe("upload origins (NEXT_PUBLIC_UPLOAD_ORIGINS)", () => {
  const upload = "https://0123abc.r2.cloudflarestorage.com";
  const csp = buildCsp({ ...base, uploadOrigins: `${upload}, ${upload}/` });
  it("are added to connect-src only, exactly", () => {
    expect(directive(csp, "connect-src")).toBe(`connect-src 'self' https://abc.supabase.co https://img.example.com https://cdn.example.com ${upload}`);
    for (const other of csp.split("; ").filter((d) => !d.startsWith("connect-src "))) expect(other).not.toContain("r2.cloudflarestorage.com");
  });
  it("allow nothing from R2 unless configured", () => {
    expect(buildCsp(base)).not.toContain("r2.cloudflarestorage.com");
  });
  it("refuse wildcards, paths and anything that is not an exact origin", () => {
    for (const bad of ["https://*.r2.cloudflarestorage.com", "*", "https://x.test/bucket", "x.r2.cloudflarestorage.com", "https://x.test; script-src *"]) {
      expect(() => buildCsp({ ...base, uploadOrigins: bad }), bad).toThrow(/NEXT_PUBLIC_UPLOAD_ORIGINS/);
    }
  });
  it("reach the deployed headers, and a production build without them is warned about", () => {
    const rules = securityHeaders({ NEXT_PUBLIC_UPLOAD_ORIGINS: upload }, false);
    expect(JSON.stringify(rules)).toContain(upload);
    expect(securityWarnings({ NODE_ENV: "production" }).join(" ")).toContain("NEXT_PUBLIC_UPLOAD_ORIGINS");
    expect(securityWarnings({ NODE_ENV: "production", NEXT_PUBLIC_UPLOAD_ORIGINS: upload }).join(" ")).not.toContain("NEXT_PUBLIC_UPLOAD_ORIGINS");
  });
});
