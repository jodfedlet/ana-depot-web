/**
 * JOURNEYS H-01 / H-04 / E-05 (docs/testing/journeys.md) — regression gate of the P0 incident of 2026-12-09 ("admin sign-in fails, Google sign-in returns a 404").
 * Customer and administrator access through the REAL chain: production Vite build on the static-assets runtime (`_redirects`/`_headers` applied), real local Supabase
 * Auth (GoTrue), real Spring Boot API and PostgreSQL. Nothing is mocked. Fails when:
 *   - an auth or admin route answers 404 (or no app shell / no CSP) on direct navigation, while unknown pages must stay real 404s;
 *   - a staff member signs in with e-mail/password and does not reach the administration (fr and ht), or loses it on refresh / direct navigation;
 *   - the browser's API calls go anywhere but the API origin (no proxy through the web domain) or staff calls lack the bearer token;
 *   - a customer reaches administration content, or the API answers a customer's / anonymous / forged staff call with anything but 403 / 401 / 401;
 *   - the service worker changes any of this (same journey with the worker in control).
 * Covered elsewhere on the same stack: OAuth/PKCE callbacks with real GoTrue codes and next=/admin, expired sessions (oauth-callback), sign-up/verification (auth-real),
 * per-role permissions (roles, AdminAccessMatrixIntegrationTest). A REAL Google round trip needs a hosted Google client: e2e/hosted/google-oauth.mjs (manual, owner-run).
 */
import type { Page } from "@playwright/test";
import { api, newCustomer, signInPassword } from "../framework/api";
import { env } from "../framework/env";
import { expect, requireStack, test } from "../framework/fixtures";

requireStack();

const L = {
  fr: { submit: "Se connecter", forbidden: "Accès refusé", dashboard: "Tableau de bord", account: "Compte", signOut: "Se déconnecter" },
  ht: { submit: "Konekte", forbidden: "Aksè refize", dashboard: "Tablo bò", account: "Kont", signOut: "Dekonekte" },
} as const;
type Locale = keyof typeof L;

async function signInThroughTheForm(page: Page, locale: Locale, email: string, password: string, next: string) {
  await page.goto(`${env.web}/${locale}/auth/login?next=${encodeURIComponent(next)}`);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: L[locale].submit, exact: true }).click();
}

/** Every request the page sends to an `/api/v1/` path, with its origin and whether it carried a bearer token. */
function recordApiCalls(page: Page) {
  const calls: { origin: string; path: string; bearer: boolean }[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/v1/") && r.method() !== "OPTIONS") calls.push({ origin: u.origin, path: u.pathname, bearer: /^Bearer \S+/.test(r.headers()["authorization"] ?? "") });
  });
  return calls;
}

test("every auth, account and admin route serves the app shell with its security headers on direct load; unknown pages stay real 404s", async ({ request }) => {
  for (const locale of ["fr", "ht"]) {
    for (const path of ["auth/login", "auth/login?next=%2Fadmin", "auth/callback", "auth/callback?code=x&next=%2Fadmin", "account", "admin", "admin/dashboard"]) {
      const r = await request.get(`${env.web}/${locale}/${path}`, { maxRedirects: 0 });
      expect(r.status(), `/${locale}/${path}`).toBe(200);
      expect(await r.text(), `/${locale}/${path} is the SPA shell`).toContain('<div id="root"');
      expect(r.headers()["content-security-policy"], `/${locale}/${path} keeps its CSP`).toContain(`connect-src 'self'`);
      expect(r.headers()["x-frame-options"]).toBe("DENY");
    }
    const unknown = await request.get(`${env.web}/${locale}/auth/no-such-page-${Date.now()}`, { maxRedirects: 0 });
    expect(unknown.status(), "an unknown page is a real 404, not a soft 404").toBe(404);
  }
});

for (const locale of ["fr", "ht"] as const) {
  test(`staff (${locale}): e-mail/password sign-in → administration; refresh and direct navigation keep it; API calls go directly to the API with the token; sign-out ends it`, async ({ page }) => {
    const calls = recordApiCalls(page);
    await signInThroughTheForm(page, locale, env.staffEmail, env.staffPassword, "/admin");
    await expect(page).toHaveURL(new RegExp(`/${locale}/admin`), { timeout: 20_000 });
    const dashboard = page.getByRole("heading", { name: L[locale].dashboard, level: 1 });
    await expect(dashboard).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(L[locale].forbidden)).toHaveCount(0);

    await page.reload();
    await expect(dashboard).toBeVisible({ timeout: 20_000 });
    await page.goto(`${env.web}/${locale}/admin/dashboard`);
    await expect(dashboard).toBeVisible({ timeout: 20_000 });
    await page.goto(`${env.web}/${locale}/admin`);
    await expect(dashboard).toBeVisible({ timeout: 20_000 });

    const apiOrigin = new URL(env.api).origin;
    expect(calls.length, "the administration loaded data from the API").toBeGreaterThan(0);
    expect(calls.filter((c) => c.origin !== apiOrigin), "no API call through the web origin (no proxy)").toEqual([]);
    const staffCalls = calls.filter((c) => c.path.startsWith("/api/v1/admin/") || c.path === "/api/v1/me");
    expect(staffCalls.length).toBeGreaterThan(0);
    expect(staffCalls.filter((c) => !c.bearer), "every staff call carries the Supabase access token").toEqual([]);

    await page.getByRole("button", { name: L[locale].account }).click();
    await page.getByRole("button", { name: L[locale].signOut }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/auth/login`), { timeout: 20_000 });
    await page.goto(`${env.web}/${locale}/admin/dashboard`);
    await expect(page).toHaveURL(new RegExp(`/${locale}/auth/login\\?next=`), { timeout: 20_000 });
    await expect(dashboard).toHaveCount(0);
  });

  test(`customer (${locale}): e-mail/password sign-in → account, kept on refresh; /admin is refused with no administration data; sign-out ends it`, async ({ page }) => {
    const customer = await newCustomer();
    const calls = recordApiCalls(page);
    await signInThroughTheForm(page, locale, customer.email, customer.password, "/account");
    await expect(page).toHaveURL(new RegExp(`/${locale}/account`), { timeout: 20_000 });
    await expect(page.getByText(customer.email).first()).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(page.getByText(customer.email).first()).toBeVisible({ timeout: 20_000 });

    await page.goto(`${env.web}/${locale}/admin/dashboard`);
    await expect(page.getByRole("heading", { name: L[locale].forbidden })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { name: L[locale].dashboard, level: 1 })).toHaveCount(0);
    expect(calls.filter((c) => c.path.startsWith("/api/v1/admin/")), "the client gate sends no administration request for a customer").toEqual([]);

    await page.goto(`${env.web}/${locale}/account`);
    await page.getByRole("button", { name: L[locale].signOut }).first().click();
    await page.goto(`${env.web}/${locale}/account`);
    await expect(page.locator('input[type="password"]').or(page.getByRole("link", { name: L[locale].submit })).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(customer.email)).toHaveCount(0);
  });
}

test("API authorization, direct HTTP: no token 401, forged token 401, customer 403 on staff reads and writes, staff 200", async () => {
  const customer = await newCustomer();
  const customerToken = await signInPassword(customer.email, customer.password);
  const staffToken = await signInPassword(env.staffEmail, env.staffPassword);
  const forged = `${staffToken.split(".").slice(0, 2).join(".")}.${Buffer.from("not-the-signature").toString("base64url")}`;

  const customerMe = (await api("/me", { token: customerToken })).json;
  expect([customerMe.staff, customerMe.permissions], "a customer resolves to no staff membership and no permission").toEqual([false, []]);
  const staffMe = (await api("/me", { token: staffToken })).json;
  expect(staffMe.staff, "the staff identity resolves to its membership").toBe(true);
  expect(staffMe.permissions.length, "and to the permissions of its role").toBeGreaterThan(0);

  for (const path of ["/admin/reservations?size=1", "/admin/products?size=1", "/admin/settings/pickup", "/admin/staff"]) {
    expect((await api(path)).status, `anonymous ${path}`).toBe(401);
    expect((await api(path, { token: forged })).status, `forged token ${path}`).toBe(401);
    expect((await api(path, { token: customerToken })).status, `customer ${path}`).toBe(403);
  }
  for (const path of ["/admin/reservations?size=1", "/admin/products?size=1", "/admin/settings/pickup"]) {
    expect((await api(path, { token: staffToken })).status, `staff ${path}`).toBe(200);
  }
  const write = await api("/admin/categories", { method: "POST", token: customerToken, idempotent: true, body: { slug: `nope-${Date.now()}`, name: { fr: "x", ht: "x" }, active: false, displayOrder: 1, attributes: [] } });
  expect(write.status, "customer write on a staff endpoint").toBe(403);
});

test.describe("with the service worker in control", () => {
  test.use({ serviceWorkers: "allow" });
  test("staff sign-in, refresh and direct /admin behave the same; sign-in and callback pages are never served from a stale cache", async ({ page }) => {
    await page.goto(`${env.web}/fr`);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { message: "the worker controls the page" }).toBe(true);

    await signInThroughTheForm(page, "fr", env.staffEmail, env.staffPassword, "/admin");
    const dashboard = page.getByRole("heading", { name: L.fr.dashboard, level: 1 });
    await expect(dashboard).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(dashboard).toBeVisible({ timeout: 20_000 });
    await page.goto(`${env.web}/ht/admin`);
    await expect(page.getByRole("heading", { name: L.ht.dashboard, level: 1 })).toBeVisible({ timeout: 20_000 });
    const callback = await page.goto(`${env.web}/fr/auth/callback?next=%2Fadmin`);
    expect(callback?.status(), "the callback document comes from the host, 200").toBe(200);
  });
});
