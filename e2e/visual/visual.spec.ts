/**
 * VISUAL REGRESSION (docs/testing/playwright.md, "Visual baselines"). Deterministic by construction:
 *   - data: the API is answered by route handlers with the contract fixtures of src/lib/api/fixtures.ts (no database, no clock-dependent data)
 *   - time: the page clock is frozen; animations and the text caret are disabled; reduced motion; service workers blocked (no cache state)
 *   - rendering: Chromium only, fixed viewport, locale and timezone; baselines are stored per platform by Playwright ({platform} in the path) and are regenerated
 *     only on purpose: `npm run test:visual -- --update-snapshots`, reviewed in the diff like code.
 * A dynamic region that cannot be made deterministic is MASKED (listed per screenshot), never excluded silently.
 */
import { expect, type Page, test } from "@playwright/test";
import { category, mattress, pickupAvailable, simple } from "../../src/lib/api/fixtures";
import { API_ORIGIN } from "../spa/support";

const products = [mattress, simple];
async function stubCatalog(page: Page) {
  await page.route(`${API_ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const origin = (await route.request().headerValue("origin")) ?? "*";
    const ok = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": origin, "access-control-expose-headers": "x-correlation-id", "x-correlation-id": "visual" }, body: JSON.stringify(body) });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": origin, "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST" } });
    const p = url.pathname;
    if (p === "/api/v1/categories") return ok([category]);
    if (p.startsWith("/api/v1/categories/")) return ok(category);
    if (p === "/api/v1/products" || p === "/api/v1/products/search") return ok({ items: products, page: 0, size: 12, totalItems: products.length, totalPages: 1 });
    const one = products.find((x) => p === `/api/v1/products/${x.slug}` || p === `/api/v1/products/${x.id}`);
    if (one) return ok(one);
    if (p === "/api/v1/store/pickup") return ok(pickupAvailable);
    if (p === "/api/v1/store/policies") return ok({ termsVersion: null, termsUrl: null, termsRequired: false, payAtPickup: true, onlineCardEnabled: false, pendingReviewHours: 24, guestMaxUnits: 50 });
    if (p === "/api/v1/store/payment-options") return ok({ online: false, onlineStatus: "DISABLED", atPickup: true, summary: [], manualMethods: [] });
    return route.fulfill({ status: 503, contentType: "application/problem+json", headers: { "access-control-allow-origin": origin }, body: JSON.stringify({ status: 503, code: "visual_stub_unavailable" }) });
  });
  await page.route("**/auth/v1/settings*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ external: { email: true }, disable_signup: false }) }));
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-01T15:00:00Z"));
  await stubCatalog(page);
});

const screens: { name: string; path: string; ready: (page: Page) => Promise<void> }[] = [
  { name: "home-fr", path: "/fr", ready: async (p) => { await expect(p.getByRole("link", { name: "Matelas" }).first()).toBeVisible(); } },
  { name: "home-ht", path: "/ht", ready: async (p) => { await expect(p.getByRole("link", { name: "Matla" }).first()).toBeVisible(); } },
  { name: "products-fr", path: "/fr/products", ready: async (p) => { await expect(p.getByRole("link", { name: new RegExp(mattress.name.fr!) }).first()).toBeVisible(); } },
  { name: "product-detail-fr", path: `/fr/products/${mattress.slug}`, ready: async (p) => { await expect(p.getByRole("heading", { level: 1 })).toHaveText(mattress.name.fr!); } },
  { name: "cart-empty-fr", path: "/fr/cart", ready: async (p) => { await expect(p.getByRole("heading", { level: 1 })).toBeVisible(); } },
  { name: "login-fr", path: "/fr/auth/login", ready: async (p) => { await expect(p.locator('input[type="password"]')).toBeVisible(); } },
  { name: "not-found-fr", path: "/fr/this-page-does-not-exist", ready: async (p) => { await expect(p.getByRole("heading").first()).toBeVisible(); } },
];

for (const s of screens) {
  test(`${s.name} matches its baseline`, async ({ page }) => {
    await page.goto(s.path);
    await s.ready(page);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`${s.name}.png`, { fullPage: true, animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.002 });
  });
}
