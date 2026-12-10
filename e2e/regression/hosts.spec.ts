/**
 * What the static host answers, before any JavaScript runs — the layer where the incident happened (/admin was a 404 because the host ignored the rewrite file).
 * Every host named in HOSTS is checked: `name=url` pairs; a name ending in `-no-rules` is a host with no routing or header configuration at all.
 */
import { expect, test } from "@playwright/test";
import { adminCreatePages, adminPages, prefixed, productionHost, publicPages } from "./support";

const hosts = (process.env.HOSTS ?? (process.env.BASE_URL ? `target=${process.env.BASE_URL}` : ""))
  .split(",").filter(Boolean).map((h) => ({ name: h.slice(0, h.indexOf("=")), url: h.slice(h.indexOf("=") + 1).replace(/\/+$/, "") }));
const staticPaths = [...publicPages, "/checkout", "/account", "/account/orders", "/account/reservations", "/auth/login?next=%2Fadmin", "/auth/callback?code=x", "/admin",
  "/admin/orders", ...adminPages.map((p) => p.path), ...adminCreatePages];
const formerPaths = ["/fr", "/ht/admin", "/en/admin", "/fr/products", "/ht/auth/login"];
const parameterPaths = ["/admin/products/11111111-1111-1111-1111-111111111111", "/admin/reservations/ANA-TEST00", "/products/some-product", "/categories/some-category", "/reservations/ANA-TEST00"];
const unknownPaths = ["/no-such-page", "/admin/no-such-module", "/fr/no-such-page", "/api/v1/categories", "/assets/no-such-file.js"];
const SHELL = '<div id="root"';

for (const host of hosts) {
  const configured = !host.name.endsWith("-no-rules");
  test.describe(`${host.name} (${host.url})`, () => {
    test.skip(!productionHost, "a development server is not a static host");

    test("every address without a parameter is the application, status 200, with no redirect", async ({ request }) => {
      for (const path of [...staticPaths, ...formerPaths]) {
        const r = await request.get(`${host.url}${path}`, { maxRedirects: 0 });
        expect.soft(r.status(), path).toBe(200);
        expect.soft(await r.text(), path).toContain(SHELL);
      }
    });

    test("addresses with a parameter", async ({ request }) => {
      for (const path of parameterPaths) {
        const r = await request.get(`${host.url}${path}`, { maxRedirects: 0 });
        // without rewrite rules the visitor still gets the application (404.html is it), with the wrong status: the rules must be applied
        expect.soft(r.status(), path).toBe(configured ? 200 : 404);
        expect.soft(await r.text(), path).toContain(SHELL);
      }
    });

    test("unknown addresses are real 404s", async ({ request }) => {
      for (const path of unknownPaths) expect.soft((await request.get(`${host.url}${path}`, { maxRedirects: 0 })).status(), path).toBe(404);
    });

    test("security headers and caching", async ({ request }) => {
      for (const path of ["/", "/admin", "/admin/products", "/auth/login", "/products"]) {
        const r = await request.get(`${host.url}${path}`);
        const body = await r.text();
        const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(body)?.[1]?.replace(/&#39;|&apos;/g, "'") ?? "";
        expect.soft(meta, `${path} carries the policy in the page itself`).toContain("script-src 'self'");
        if (!configured) continue;
        const h = r.headers();
        expect.soft(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
        expect.soft(h["content-security-policy"], path).toContain("script-src 'self';");
        if (process.env.API_URL) expect.soft(h["content-security-policy"], path).toContain(new URL(process.env.API_URL).origin);
        expect.soft(h["x-content-type-options"], path).toBe("nosniff");
        expect.soft(h["x-frame-options"], path).toBe("DENY");
        expect.soft(h["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
        if (/^\/(admin|auth)/.test(path)) expect.soft(h["cache-control"], path).toContain("no-store");
      }
    });

    test("every script, style and icon the pages reference exists; no link carries a language", async ({ request }) => {
      for (const path of ["/", "/admin", "/auth/login", "/products"]) {
        const body = await (await request.get(`${host.url}${path}`)).text();
        const refs = [...body.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]).filter((u) => u.startsWith("/"));
        expect(refs.some((u) => u.startsWith("/assets/")), `${path} references its bundle`).toBe(true);
        expect.soft(refs.filter(prefixed), path).toEqual([]);
        for (const ref of refs.filter((u) => /\.(js|css|svg|png|ico|webmanifest)$/.test(u))) expect.soft((await request.get(`${host.url}${ref}`)).status(), ref).toBe(200);
      }
    });
  });
}
