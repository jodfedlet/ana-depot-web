import { describe, expect, it } from "vitest";
import { assetOriginsOf, buildCsp, originOf } from "./csp";
import { PRIVATE_PATHS } from "../seo/head";
import { MAX_HEADER_RULES, PRIVATE_PAGE_PREFIXES, buildHeadersFile, securityWarnings } from "./headers";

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
  it("allows error reports to the origin of the DSN, without its key, and nowhere without one", () => {
    expect(directive(buildCsp({ ...base, sentryDsn: "https://key@o1.ingest.sentry.io/42" }), "connect-src")).toMatch(/ https:\/\/o1\.ingest\.sentry\.io$/);
    expect(directive(buildCsp({ ...base, sentryDsn: "" }), "connect-src")).not.toContain("sentry");
  });
  it("allows only the configured API origin in connect-src, not its path", () => {
    const csp = buildCsp({ ...base, apiUrl: "https://api.dev.example.com/api/v1" });
    expect(directive(csp, "connect-src")).toContain("https://api.dev.example.com");
    expect(directive(csp, "connect-src")).not.toContain("/api/v1");
    expect(directive(csp, "connect-src")).not.toContain("*");
  });
  it("allows uploads to the exact configured object-store origin only: nothing by default, never a wildcard", () => {
    const store = "https://acc123.r2.cloudflarestorage.com";
    expect(directive(buildCsp({ ...base, uploadOrigins: `${store}/bucket` }), "connect-src")).toBe(`connect-src 'self' https://abc.supabase.co https://img.example.com https://cdn.example.com ${store}`);
    expect(buildCsp({ ...base, uploadOrigins: "https://*.r2.cloudflarestorage.com" })).toBe(csp);
    expect(csp).not.toContain("r2.cloudflarestorage.com");
  });
  it("allows images from the asset origins, data and blob only", () => {
    expect(directive(csp, "img-src")).toBe("img-src 'self' data: blob: https://img.example.com https://cdn.example.com");
  });
  it("closes the dangerous directives", () => {
    for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "frame-src 'none'", "worker-src 'self'", "manifest-src 'self'", "default-src 'self'"]) expect(csp).toContain(d);
  });
  it("production script-src is 'self' only: no inline script, no eval (2026-12-08)", () => {
    expect(directive(csp, "script-src")).toBe("script-src 'self'");
  });
  it("development alone allows the inline Fast Refresh preamble", () => {
    expect(directive(buildCsp({ ...base, development: true }), "script-src")).toBe("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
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

/** Parses the generated Cloudflare `_headers` text: path -> header lines (detach lines `! Name` kept as-is). */
function parseHeaders(text: string): Map<string, string[]> {
  const rules = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of text.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    if (!line.startsWith(" ")) rules.set(line, (current = []));
    else current?.push(line.trim());
  }
  return rules;
}
const value = (lines: string[] | undefined, name: string) => lines?.find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2);

describe("buildHeadersFile (dist/_headers)", () => {
  const rules = (env: Record<string, string | undefined>) => parseHeaders(buildHeadersFile(env, false));
  it("every robots-disallowed section is noindex at the HTTP level (regression: the shell had no noindex for crawlers)", () => {
    const r = rules({});
    for (const p of PRIVATE_PATHS) for (const path of [p, `${p}/*`]) expect(r.get(path), path).toContain("X-Robots-Tag: noindex, nofollow");
    expect(r.get("/cart")).not.toContain("Cache-Control: private, no-store"); // the cart page is not private data: noindex only
    expect(r.get("/products/*") ?? []).not.toContain("X-Robots-Tag: noindex, nofollow");
  });
  it("the former locale-prefixed addresses only redirect: revalidated and never indexed", () => {
    const r = rules({});
    for (const l of ["fr", "ht", "en"]) for (const path of [`/${l}`, `/${l}/*`]) {
      expect(value(r.get(path), "Cache-Control"), path).toBe("no-cache");
      expect(r.get(path), path).toContain("X-Robots-Tag: noindex, nofollow");
    }
  });
  it("private sections keep no-store (every one of them is also robots-disallowed)", () => {
    for (const p of PRIVATE_PAGE_PREFIXES) expect(PRIVATE_PATHS as readonly string[]).toContain(`/${p}`);
  });
  it("never lists the same path twice", () => {
    const paths = buildHeadersFile({}, false).split("\n").filter((line) => line.startsWith("/"));
    expect(paths.length).toBe(new Set(paths).size);
  });
  it(`stays within Cloudflare's ${MAX_HEADER_RULES} _headers rules`, () => {
    expect(rules({ EMBED_ALLOWED_ORIGINS: "https://a.test", SECURITY_HTTPS_ONLY: "true" }).size).toBeLessThanOrEqual(MAX_HEADER_RULES);
  });
  it("sets the baseline headers on every path", () => {
    const all = rules({ VITE_SUPABASE_URL: base.supabaseUrl, VITE_API_BASE_URL: "https://api.example.com" }).get("/*");
    expect(value(all, "X-Content-Type-Options")).toBe("nosniff");
    expect(value(all, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(value(all, "X-Frame-Options")).toBe("DENY");
    expect(value(all, "Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(value(all, "Permissions-Policy")).toContain("camera=()");
    expect(directive(value(all, "Content-Security-Policy") ?? "", "connect-src")).toContain("https://api.example.com");
  });
  it("HSTS only when the deployment is HTTPS-only", () => {
    expect(value(rules({}).get("/*"), "Strict-Transport-Security")).toBeUndefined();
    expect(value(rules({ SECURITY_HTTPS_ONLY: "true" }).get("/*"), "Strict-Transport-Security")).toContain("max-age=63072000");
  });
  it("report-only mode renames the header instead of adding a second policy", () => {
    const all = rules({ SECURITY_CSP_REPORT_ONLY: "1" }).get("/*");
    expect(value(all, "Content-Security-Policy")).toBeUndefined();
    expect(value(all, "Content-Security-Policy-Report-Only")).toBeTruthy();
  });
  it("the former language-prefixed embed addresses keep the same framing exception (partner pages still use them)", () => {
    const all = rules({ EMBED_ALLOWED_ORIGINS: "https://partner.example" });
    for (const path of ["/fr/embed/*", "/ht/embed/*", "/en/embed/*"]) expect(all.get(path), path).toEqual(all.get("/embed/*"));
  });

  it("embed routes detach the site-wide framing headers and can be framed only by self and configured origins", () => {
    const embed = rules({}).get("/embed/*")!;
    expect(embed).toContain("! Content-Security-Policy");
    expect(embed).toContain("! X-Frame-Options");
    expect(value(embed, "X-Frame-Options")).toBeUndefined();
    expect(value(embed, "Content-Security-Policy")).toContain("frame-ancestors 'self'");
    const opened = value(rules({ EMBED_ALLOWED_ORIGINS: "https://partner.example" }).get("/embed/*"), "Content-Security-Policy");
    expect(opened).toContain("frame-ancestors 'self' https://partner.example");
    expect(opened).not.toContain("javascript:");
  });
  it("private pages are never stored; hashed assets are immutable; HTML and the service worker revalidate", () => {
    const r = rules({});
    const privatePaths = [...r].filter(([, lines]) => lines.includes("Cache-Control: private, no-store")).map(([path]) => path);
    expect([...privatePaths].sort()).toEqual(PRIVATE_PAGE_PREFIXES.flatMap((p) => [`/${p}`, `/${p}/*`]).sort());
    expect(privatePaths).toContain("/account");
    expect(privatePaths).toContain("/admin");
    expect(PRIVATE_PAGE_PREFIXES.join(" ")).toMatch(/admin.*account.*auth.*reservations.*payment/);
    expect(value(r.get("/assets/*"), "Cache-Control")).toContain("immutable");
    expect(value(r.get("/sw.js"), "Cache-Control")).toContain("no-cache");
    expect(value(r.get("/products/*"), "Cache-Control")).toBe("no-cache");
  });
  it("cannot be injected through an environment value", () => {
    const text = buildHeadersFile({ VITE_SUPABASE_URL: "https://ok.test\n/*\n  X-Evil: 1", EMBED_ALLOWED_ORIGINS: "https://p.test\nX-Evil: 1" }, false);
    expect(text).not.toContain("X-Evil");
  });
  it("warns in production when no asset origin is configured", () => {
    const store = { VITE_UPLOAD_ORIGINS: "https://acc.r2.cloudflarestorage.com" };
    expect(securityWarnings({ SECURITY_HTTPS_ONLY: "true", ...store })).toHaveLength(1);
    expect(securityWarnings({ SECURITY_HTTPS_ONLY: "true", VITE_ASSET_ORIGINS: "https://i.test", ...store })).toHaveLength(0);
    expect(securityWarnings({ SECURITY_HTTPS_ONLY: "true", VITE_ASSET_ORIGINS: "https://i.test" })).toEqual([expect.stringContaining("VITE_UPLOAD_ORIGINS")]);
    expect(securityWarnings({}, false)).toHaveLength(0);
  });
});
