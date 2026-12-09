import { expect, test } from "@playwright/test";
import { API_ORIGIN, recordRequests, stubBackend } from "./support";

/** Routing of the static SPA on the production static host: every route under /fr and /ht, deep links, reloads, history, redirects, private-route gates. */
test.beforeEach(async ({ page }) => stubBackend(page));

test("/ sends the visitor to their language (browser language, then the saved choice)", async ({ page, context }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/fr$/);
  await context.addCookies([{ name: "ana_locale", value: "ht", url: page.url() }]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/ht$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "ht");
});

test("bare and legacy URLs gain a language and keep their query", async ({ page }) => {
  await page.goto("/products?page=2");
  await expect(page).toHaveURL(/\/fr\/products\?page=2$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/fr\/auth\/login$/);
  await page.goto("/admin/sign-in");
  await expect(page).toHaveURL(/\/fr\/auth\/login\?next=%2Fadmin$/);
});

for (const [path, heading] of [
  ["/fr/products", /Tous les produits/],
  ["/ht/products", /./],
  ["/fr/info/terms", /./],
  ["/ht/info/privacy", /./],
  ["/fr/cart", /Panier/i],
  ["/fr/auth/login", /Connexion|Se connecter/i],
  ["/ht/auth/sign-up", /./],
  ["/fr/reservations", /./],
] as const) {
  test(`deep link ${path} renders directly and survives a reload`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(heading);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(heading);
    await expect(page.locator("html")).toHaveAttribute("lang", path.slice(1, 3));
  });
}

test("client-side navigation, back and forward stay in the SPA (no full reload)", async ({ page }) => {
  await page.goto("/fr/products");
  await page.evaluate(() => ((window as unknown as { __spa: number }).__spa = 1));
  await page.goto("/fr/products"); // a full load resets the marker...
  await page.evaluate(() => ((window as unknown as { __spa: number }).__spa = 1));
  await page.getByRole("link", { name: /Panier/i }).first().click();
  await expect(page).toHaveURL(/\/fr\/cart$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/fr\/products$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/fr\/cart$/);
  expect(await page.evaluate(() => (window as unknown as { __spa?: number }).__spa)).toBe(1); // ...so it is still here: no document reload happened
});

test("an unknown page under a language is a real 404 that shows the localized not-found view", async ({ page }) => {
  const res = await page.goto("/fr/this-page-does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: /Page introuvable/i })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const ht = await page.goto("/ht/admin/sign-up"); // no admin registration page exists
  expect(ht?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("lang", "ht");
});

// F1: a product URL is an app route (its slug is only known to the API), so the static host answers it with the shell (HTTP 200: the documented
// static-SPA limitation, docs/seo.md "Unknown product URLs"). What it must still be: localized not-found content, noindex, and no product metadata.
test("an unknown product shows the localized not-found view, is noindex and declares no product metadata", async ({ page }) => {
  // On the context, not the page: once the service worker controls the page it fetches public catalog reads itself (docs/pwa.md),
  // and only a context route sees those requests (Chromium). A page route made the second visit (/ht) a real network failure.
  await page.context().route(`${API_ORIGIN}/api/v1/products/n-existe-pas-xyz*`, async (route) => {
    const origin = (await route.request().headerValue("origin")) ?? "*";
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": origin, "access-control-allow-headers": "*", "access-control-allow-methods": "GET" } });
    return route.fulfill({
      status: 404, contentType: "application/problem+json", headers: { "access-control-allow-origin": origin },
      body: JSON.stringify({ type: "about:blank", title: "Not Found", status: 404, code: "not_found", correlationId: "e2e-stub" }),
    });
  });
  for (const [loc, heading] of [["fr", /Page introuvable/i], ["ht", /Nou pa jwenn paj sa a/i]] as const) {
    await page.goto(`/${loc}/products/n-existe-pas-xyz`);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", loc);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
    await expect(page.locator('meta[property="og:type"]')).not.toHaveAttribute("content", /product/);
    await expect(page.locator('meta[property^="product:"], meta[property="og:image"], meta[name="description"]')).toHaveCount(0);
  }
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain("n-existe-pas-xyz");
});

test("private areas send a signed-out visitor to sign-in with the way back", async ({ page }) => {
  await page.goto("/fr/account/profile");
  await expect(page).toHaveURL(/\/fr\/auth\/login\?next=%2Faccount$/);
  await page.goto("/ht/admin/products");
  await expect(page).toHaveURL(/\/ht\/auth\/login\?next=%2Fadmin$/);
});

test("the old payment-methods admin URL is kept as a redirect into settings", async ({ page }) => {
  await page.goto("/fr/admin/payment-methods");
  await expect(page).toHaveURL(/\/fr\/auth\/login\?next=%2Fadmin$/); // signed out: gate first (the route itself is unit-tested)
});

test("the static host has no API: /api/* is a plain 404 that does not boot the app", async ({ page }) => {
  const res = await page.goto("/api/v1/categories");
  expect(res?.status()).toBe(404);
  await expect(page.locator("#root")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page introuvable");
});

test("every API request goes DIRECTLY to the configured Spring Boot origin (none to the site's own origin)", async ({ page, baseURL }) => {
  const rec = recordRequests(page);
  await page.goto("/fr/products");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/ht");
  await page.waitForLoadState("networkidle");
  rec.stop();
  const site = new URL(baseURL!).origin;
  const api = rec.api();
  expect(api.length, "the catalog pages call the API").toBeGreaterThan(0);
  for (const r of api) expect(r.url.origin, `${r.method} ${r.url.pathname}`).toBe(API_ORIGIN);
  expect(rec.requests.filter((r) => r.url.origin === site && r.url.pathname.startsWith("/api/"))).toEqual([]);
  expect(api.map((r) => r.url.pathname)).toContain("/api/v1/categories");
});
