import { expect, test } from "@playwright/test";
import { API_ORIGIN, stubBackend } from "./support";

test.beforeEach(async ({ page }) => stubBackend(page));

test("a prerendered public page has its real head in the HTML (crawlers without JavaScript)", async ({ request }) => {
  const html = await (await request.get("/products")).text();
  expect(html).toMatch(/<title data-seo>All products · Ana Dépôt<\/title>/); // crawlers get the fallback language
  expect(html).toMatch(/<meta name="description" content="[^"]+" data-seo>/);
  expect(html).not.toContain("hreflang"); // one address serves every language
  expect(html).toMatch(/<meta property="og:title" content="All products" data-seo>/);
  const home = await (await request.get("/")).text();
  expect(home).toContain('"@type":"Organization"');
  expect(home).toContain('"@type":"WebSite"');
});

test("the running app keeps exactly one title and one canonical, and private pages are noindex", async ({ page }) => {
  await page.goto("/products");
  await expect(page).toHaveTitle("Tous les produits · Ana Dépôt");
  await expect(page.locator("head title")).toHaveCount(1);
  expect(await page.locator('head link[rel="canonical"]').count()).toBeLessThanOrEqual(1);
  await page.goto("/cart");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('head link[rel="canonical"]')).toHaveCount(0);
  await page.goto("/auth/login");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
});

test("robots.txt and the sitemap keep private pages and /api out", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  for (const p of ["/admin", "/account", "/auth", "/cart", "/api/"]) expect(robots).toContain(`Disallow: ${p}`);
  const sitemap = await request.get("/sitemap.xml");
  if (sitemap.ok()) expect(await sitemap.text()).not.toMatch(/\/(admin|account|auth|cart|reserve|search)\b/);
});

test("security headers: CSP connect-src allows the API origin; the site cannot be framed; private shells are not stored", async ({ request }) => {
  const res = await request.get("/products");
  const csp = res.headers()["content-security-policy"] ?? "";
  expect(/connect-src[^;]*/.exec(csp)?.[0]).toContain(API_ORIGIN);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect((await request.get("/admin")).headers()["cache-control"]).toContain("no-store");
  expect((await request.get("/account/profile")).headers()["cache-control"]).toContain("no-store");
});

test("the service worker installs, and its caches never hold an API answer or a private page", async ({ page }) => {
  await page.goto("/products");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.goto("/info/terms");
  await page.goto("/cart");
  // the worker stores a page after answering it: wait until the last public page visited is in its caches, then read them
  await expect.poll(() => page.evaluate(async () => {
    for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) if (new URL(req.url).pathname === "/cart") return true;
    return false;
  }), { timeout: 10_000 }).toBe(true);
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) out.push(req.url);
    return out;
  });
  expect(cached.length).toBeGreaterThan(0);
  expect(cached.filter((u) => u.startsWith(API_ORIGIN) || new URL(u).pathname.startsWith("/api/"))).toEqual([]);
  // The private segments of the service-worker policy (src/pwa/policy.js). The cart shell IS cacheable on purpose: it holds no personal data (the lines live on
  // the device) and the cart must open offline.
  expect(cached.filter((u) => /^\/(admin|account|auth|reserve|reservations|payment)(\/|$)/.test(new URL(u).pathname))).toEqual([]);
  expect(cached.some((u) => new URL(u).pathname.startsWith("/assets/"))).toBe(true);
});
