import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type * as Policy from "./policy";

// policy.js is a classic script concatenated into the service worker (vite/plugins.ts): evaluate it exactly that way, with a worker-like `self`.
const P = (() => {
  const self: { AnaPolicy?: typeof Policy } = {};
  runInNewContext(readFileSync(new URL("./policy.js", import.meta.url), "utf8"), { self, URL });
  return self.AnaPolicy as typeof Policy;
})();

const ORIGIN = "https://shop.example";
const API = "https://api.example";
const base = { method: "GET", mode: "cors", destination: "", origin: ORIGIN, assetOrigins: ["https://img.example"] };
const classify = (url: string, extra: Partial<Policy.ClassifyInput> = {}) => P.classify({ ...base, url, ...extra });
const nav = (path: string) => classify(`${ORIGIN}${path}`, { mode: "navigate", destination: "document" });

describe("classify: what the worker may touch", () => {
  it("keeps hashed build assets and the offline notice", () => {
    expect(classify(`${ORIGIN}/assets/index-a1B2c3.js`)).toBe("static");
    expect(classify(`${ORIGIN}/offline`)).toBe("shell");
  });

  it("serves public storefront pages from the saved copy only for an allow-list of paths", () => {
    for (const p of ["/", "/fr", "/ht", "/fr/products", "/fr/products/clou-acier", "/ht/cart", "/fr/search", "/fr/info/privacy"]) expect(nav(p)).toBe("page");
  });

  it("treats every private or transactional navigation as live-only (never cached)", () => {
    for (const p of ["/fr/admin", "/fr/admin/products/1", "/ht/account", "/fr/account/profile", "/fr/auth/login", "/fr/auth/callback", "/fr/reserve", "/fr/reserve/confirmation/ANA-1", "/fr/reservations", "/ht/reservations/ANA-1", "/fr/payment/return", "/ht/payment/cancelled"]) {
      expect(nav(p)).toBe("private-page");
    }
  });

  it("treats an unknown page as private (safe by default)", () => {
    expect(nav("/fr/something-new")).toBe("private-page");
    expect(nav("/fr/products/a/b")).toBe("private-page");
  });

  // Requirement change (F5, docs/pwa.md "Offline catalog"): public catalog reads of the CONFIGURED API are now kept for offline reading.
  // Everything else this test protected still holds: same-origin /api, any other origin, a build without an API origin, and every private endpoint.
  it("never intercepts browser API requests except public catalog reads of the configured API", () => {
    for (const p of ["/api/v1/products", "/api/v1/products/search", "/api/v1/products/clou-acier", "/api/v1/categories", "/api/v1/categories/maison", "/api/v1/store/pickup"]) {
      expect(classify(`${ORIGIN}${p}`)).toBe("bypass");
      expect(classify(`${API}${p}`)).toBe("bypass"); // no API origin configured: nothing is kept
      expect(classify(`${ORIGIN}${p}`, { apiOrigin: API })).toBe("bypass"); // the site itself has no /api
    }
    for (const p of ["/api/v1/admin/products", "/api/v1/admin/reports/overview", "/api/v1/me", "/api/v1/me/reservations", "/api/v1/reservations", "/api/v1/reservations/lookup", "/api/v1/uploads", "/actuator/health"]) {
      expect(classify(`${ORIGIN}${p}`)).toBe("bypass");
    }
    expect(classify("https://other-api.example/api/v1/products")).toBe("bypass");
  });

  it("keeps only the public catalog paths of the configured API (products, product details, search, categories)", () => {
    const api = (p: string, extra: Partial<Policy.ClassifyInput> = {}) => classify(`${API}${p}`, { apiOrigin: API, ...extra });
    for (const p of ["/api/v1/products", "/api/v1/products?category=maison&page=2", "/api/v1/products/search?q=tapis", "/api/v1/products/clou-acier", "/api/v1/categories", "/api/v1/categories/maison"]) {
      expect(api(p)).toBe("api");
    }
  });

  it("never keeps a private, staff, reservation, order, payment or account answer of the API, even from the configured origin", () => {
    const api = (p: string, extra: Partial<Policy.ClassifyInput> = {}) => classify(`${API}${p}`, { apiOrigin: API, ...extra });
    for (const p of [
      "/api/v1/admin/products", "/api/v1/admin/products/1", "/api/v1/admin/categories", "/api/v1/admin/categories/1/products", "/api/v1/admin/reports/overview",
      "/api/v1/me", "/api/v1/me/reservations", "/api/v1/reservations", "/api/v1/reservations/lookup", "/api/v1/reservations/ANA-1", "/api/v1/payments/options",
      "/api/v1/store/pickup", "/api/v1/uploads", "/actuator/health", "/api/v1/products/a/b", "/api/v1/categories/a/products", "/api/v2/products", "/api/v1/productsx",
    ]) {
      expect(api(p)).toBe("bypass");
    }
    expect(api("/api/v1/products", { hasAuthorization: true })).toBe("bypass"); // a signed-in read is never kept
    expect(api("/api/v1/products/clou-acier", { method: "POST" })).toBe("bypass");
    expect(api("/api/v1/products", { hasRange: true })).toBe("bypass");
    expect(classify("https://other-api.example/api/v1/products", { apiOrigin: API })).toBe("bypass");
    expect(classify(`${API}/api/v1/products`, { apiOrigin: "" })).toBe("bypass");
  });

  it("never touches a request that carries credentials, a write, or a range", () => {
    expect(classify(`${ORIGIN}/api/v1/products`, { hasAuthorization: true })).toBe("bypass");
    expect(classify(`${ORIGIN}/api/v1/me`, { hasAuthorization: true })).toBe("bypass");
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(classify(`${ORIGIN}/api/v1/reservations`, { method })).toBe("bypass");
      expect(classify(`${ORIGIN}/api/v1/products`, { method })).toBe("bypass");
      expect(classify(`${ORIGIN}/fr/cart`, { method, mode: "navigate" })).toBe("bypass");
    }
    expect(classify(`${ORIGIN}/assets/a-1.js`, { hasRange: true })).toBe("bypass");
  });

  it("never touches Supabase or any other third-party origin", () => {
    expect(classify("https://abc.supabase.co/auth/v1/token?grant_type=password")).toBe("bypass");
    expect(classify("https://abc.supabase.co/auth/v1/user", { hasAuthorization: true })).toBe("bypass");
    expect(classify("https://cdn.other/lib.js", { destination: "script" })).toBe("bypass");
  });

  it("never touches same-origin data files, fetch() or the worker itself", () => {
    expect(classify(`${ORIGIN}/manifest.webmanifest`)).toBe("bypass");
    expect(classify(`${ORIGIN}/sitemap.xml`)).toBe("bypass");
    expect(classify(`${ORIGIN}/api/anything`)).toBe("bypass");
    expect(classify(`${ORIGIN}/sw.js`)).toBe("bypass");
    expect(classify(`${ORIGIN}/_next/static/a.js`)).toBe("bypass"); // a Next.js path from the previous release is never served from a cache
  });

  it("stale-while-revalidates images from the configured asset host only", () => {
    expect(classify("https://img.example/p/1.webp", { destination: "image" })).toBe("image");
    expect(classify("https://evil.example/p/1.webp", { destination: "image" })).toBe("bypass");
    expect(classify(`${ORIGIN}/sample/placeholder.svg`, { destination: "image" })).toBe("image");
    expect(classify(`${ORIGIN}/icons/icon-192.png`, { destination: "image" })).toBe("image");
  });

  it("any asset host is allowed for images when none is configured, but never for scripts", () => {
    expect(classify("https://any.example/a.png", { destination: "image", assetOrigins: [] })).toBe("image");
    expect(classify("https://any.example/a.js", { destination: "script", assetOrigins: [] })).toBe("bypass");
  });

  it("ignores non-http schemes and malformed URLs", () => {
    expect(classify("chrome-extension://abc/x.js")).toBe("bypass");
    expect(classify("not a url")).toBe("bypass");
  });
});

describe("isCacheable: what may be stored", () => {
  const ok = { status: 200, type: "basic", redirected: false, cacheControl: null };
  it("never stores bypassed or private requests, whatever the response says", () => {
    expect(P.isCacheable({ kind: "bypass", ...ok })).toBe(false);
    expect(P.isCacheable({ kind: "private-page", ...ok })).toBe(false);
  });
  it("stores only real 200 answers for public pages", () => {
    expect(P.isCacheable({ kind: "page", ...ok })).toBe(true);
    expect(P.isCacheable({ kind: "page", ...ok, status: 404 })).toBe(false);
    expect(P.isCacheable({ kind: "page", ...ok, status: 503 })).toBe(false);
    expect(P.isCacheable({ kind: "page", ...ok, redirected: true })).toBe(false);
    expect(P.isCacheable({ kind: "page", ...ok, type: "opaque" })).toBe(false);
    expect(P.isCacheable({ kind: "bypass", ...ok })).toBe(false);
  });
  it("does not store a hashed asset the server marked no-store", () => {
    expect(P.isCacheable({ kind: "static", ...ok })).toBe(true);
    expect(P.isCacheable({ kind: "static", ...ok, cacheControl: "no-store" })).toBe(false);
  });
  it("stores only real 200 JSON catalog answers (never an error body, a redirect, an opaque answer or HTML)", () => {
    const json = { ...ok, type: "cors", contentType: "application/json" };
    expect(P.isCacheable({ kind: "api", ...json })).toBe(true);
    expect(P.isCacheable({ kind: "api", ...json, contentType: "application/json;charset=UTF-8" })).toBe(true);
    expect(P.isCacheable({ kind: "api", ...json, contentType: "application/problem+json" })).toBe(false);
    expect(P.isCacheable({ kind: "api", ...json, contentType: "text/html" })).toBe(false);
    expect(P.isCacheable({ kind: "api", ...json, contentType: null })).toBe(false);
    for (const status of [204, 304, 404, 429, 500, 503]) expect(P.isCacheable({ kind: "api", ...json, status })).toBe(false);
    expect(P.isCacheable({ kind: "api", ...json, redirected: true })).toBe(false);
    expect(P.isCacheable({ kind: "api", ...json, type: "opaque", status: 0 })).toBe(false);
  });
  it("accepts opaque images (cannot be inspected, are only ever drawn) but not image errors", () => {
    expect(P.isCacheable({ kind: "image", ...ok, type: "opaque", status: 0 })).toBe(true);
    expect(P.isCacheable({ kind: "image", ...ok, status: 500 })).toBe(false);
  });
});

describe("cache versions and isolation", () => {
  it("names caches per version and kind", () => {
    expect(P.cacheName("v7", "pages")).toBe("ana-v7-pages");
  });
  it("deletes only this app's caches of OTHER versions", () => {
    expect(P.isObsoleteCache("ana-v6-pages", "v7")).toBe(true);
    expect(P.isObsoleteCache("ana-v7-pages", "v7")).toBe(false);
    expect(P.isObsoleteCache("ana-v70-pages", "v7")).toBe(true); // prefix of the version is not the version
    expect(P.isObsoleteCache("someone-else", "v7")).toBe(false);
  });
  it("purges cached public pages when a session ends", () => {
    expect(P.purgeNames("v7")).toEqual(["ana-v7-pages", "ana-v7-api"]); // F5: saved catalog answers are emptied too
  });
});

describe("offline fallbacks", () => {
  it("a locale page falls back only to itself, without its fragment", () => {
    expect(P.fallbackKeys(`${ORIGIN}/fr/products?q=a#top`)).toEqual([`${ORIGIN}/fr/products?q=a`]);
  });
  it("a bare path tries the visitor's language first", () => {
    expect(P.fallbackKeys(`${ORIGIN}/`, "ht-HT,ht;q=0.9")).toEqual([`${ORIGIN}/ht`, `${ORIGIN}/fr`]);
    expect(P.fallbackKeys(`${ORIGIN}/cart`, "fr-FR,fr;q=0.9,ht;q=0.5")).toEqual([`${ORIGIN}/fr/cart`, `${ORIGIN}/ht/cart`]);
    expect(P.fallbackKeys(`${ORIGIN}/`, null)[0]).toBe(`${ORIGIN}/fr`);
  });
  it("finds the hashed assets a page references", () => {
    const html = '<script type="module" src="/assets/index-a1.js"></script><link rel="stylesheet" href="/assets/index-b2.css"><link rel="modulepreload" href="/assets/index-a1.js"><a href="/x.js">';
    expect(P.extractStaticUrls(html)).toEqual(["/assets/index-a1.js", "/assets/index-b2.css"]);
  });
});

describe("offline catalog: expiry and the pages it makes readable", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const H = 60 * 60 * 1000;
  it("a saved catalog answer is at best 'stale' (never current) and is unusable after 24 hours", () => {
    expect(P.CATALOG_MAX_AGE_MS).toBe(24 * H);
    expect(P.catalogFreshness(now, now)).toBe("stale"); // even a second-old copy is never presented as current
    expect(P.catalogFreshness(now - 23 * H, now)).toBe("stale");
    expect(P.catalogFreshness(now - 24 * H, now)).toBe("stale");
    expect(P.catalogFreshness(now - 24 * H - 1, now)).toBe("expired");
    expect(P.catalogFreshness(String(now - H), now)).toBe("stale"); // the header value is a string
  });
  it("an unreadable or future time is treated as expired (one minute of clock skew is tolerated)", () => {
    for (const t of [null, "", "abc", Number.NaN, 0, -1, now + 60_001, now + 24 * H]) expect(P.catalogFreshness(t as number | string | null, now)).toBe("expired");
    expect(P.catalogFreshness(now + 60_000, now)).toBe("stale");
  });
  it("maps a public product or category page to the API answers it reads", () => {
    expect(P.catalogKeysForPage(`${ORIGIN}/fr/products/clou-acier`, API)).toEqual([`${API}/api/v1/products/clou-acier`]);
    expect(P.catalogKeysForPage(`${ORIGIN}/ht/categories/maison?x=1#top`, API)).toEqual([`${API}/api/v1/categories/maison`]);
  });
  it("maps nothing for other pages, private pages, or a build without an API origin", () => {
    for (const p of ["/fr", "/fr/products", "/fr/cart", "/fr/admin/products/1", "/fr/reservations/ANA-1", "/fr/products/a/b", "/xx/products/a"]) {
      expect(P.catalogKeysForPage(`${ORIGIN}${p}`, API)).toEqual([]);
    }
    expect(P.catalogKeysForPage(`${ORIGIN}/fr/products/clou-acier`, "")).toEqual([]);
    expect(P.catalogKeysForPage(`${ORIGIN}/fr/products/clou-acier`, null)).toEqual([]);
  });
  it("keeps the catalog cache bounded", () => {
    expect(P.MAX_ENTRIES.api).toBeGreaterThan(0);
    expect(P.MAX_ENTRIES.api).toBeLessThanOrEqual(200);
    expect(P.PRIVATE_KINDS).toContain("api");
  });
});
