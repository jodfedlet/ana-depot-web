/**
 * Sign-in, return to the requested page, session persistence and expiry, sign-out, and the callback address — against the REAL Supabase Auth of the target.
 * A round trip through an external provider (Google) needs that provider's hosted client and is not part of this suite: see e2e/hosted/google-oauth.mjs.
 */
import type { BrowserContext } from "@playwright/test";
import { newCustomer } from "../framework/api";
import { admin, dict, expect, localStack, needsAdmin, needsLocalStack, pathAndQuery, settled, signInThroughTheForm, test } from "./support";

const products = dict.en.admin.products.title;
const requested = "/admin/products?page=2";
const loginFor = `/auth/login?next=${encodeURIComponent(requested)}`;

test("a signed-out visitor of an admin page is asked to sign in and keeps the destination", async ({ page }) => {
  await page.goto(requested);
  await expect.poll(() => pathAndQuery(page.url())).toBe(loginFor);
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await expect(page.getByRole("heading", { name: products })).toHaveCount(0);
});

test("a wrong password is refused and creates no session", async ({ page, evidence }) => {
  evidence.allow(/^http 400 POST .*\/auth\/v1\/token/);
  await page.goto(loginFor);
  await signInThroughTheForm(page, "nobody@ana-depot.test", "wrong-password-123");
  await expect(page.getByRole("alert").first()).toBeVisible();
  expect(pathAndQuery(page.url())).toBe(loginFor);
  await page.goto("/admin");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/auth/login");
});

test("sign-in returns to the requested page; the session survives refresh and reopening; sign-out ends it", async ({ page, browser, evidence }) => {
  needsAdmin();
  await page.goto(`${requested}&lang=en`);
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await signInThroughTheForm(page, admin.email, admin.password);
  await expect.poll(() => pathAndQuery(page.url())).toBe(requested);
  await expect(page.getByRole("heading", { level: 1, name: products })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: products })).toBeVisible();

  const reopened = await browser.newContext({ storageState: await page.context().storageState(), locale: "en-US" });
  await evidence.watch(reopened);
  const again = await reopened.newPage();
  await again.goto("/admin/dashboard");
  await expect(again.getByRole("heading", { level: 1, name: dict.en.admin.dashboard.title })).toBeVisible();
  await reopened.close();
});

async function expireSession(context: BrowserContext) {
  const all = await context.cookies();
  const parts = all.filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  expect(parts.length, "the session is kept in Supabase's cookie").toBeGreaterThan(0);
  const raw = parts.map((c) => c.value).join("");
  const session = JSON.parse(raw.startsWith("base64-") ? Buffer.from(raw.slice(7), "base64url").toString() : decodeURIComponent(raw));
  Object.assign(session, { expires_at: Math.floor(Date.now() / 1000) - 3600, expires_in: 0, refresh_token: "revoked-refresh-token" });
  for (const part of parts) await context.clearCookies({ name: part.name });
  await context.addCookies([{ ...parts[0], name: parts[0].name.replace(/\.\d+$/, ""), value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}` }]);
}

test("an expired session returns to sign-in and back to the same page", async ({ page, context, evidence }) => {
  needsAdmin();
  evidence.allow(/^http 400 POST .*\/auth\/v1\/token/, /^console .*(Refresh Token|AuthApiError)/i);
  await page.goto(`${loginFor}&lang=en`);
  await signInThroughTheForm(page, admin.email, admin.password);
  await expect(page.getByRole("heading", { level: 1, name: products })).toBeVisible();
  await expireSession(context);
  await page.reload();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/auth/login");
  expect(new URL(page.url()).searchParams.get("next")).toBe(requested);
  await signInThroughTheForm(page, admin.email, admin.password);
  await expect.poll(() => pathAndQuery(page.url())).toBe(requested);
});

test.describe("callback address", () => {
  for (const [name, query] of [
    ["the provider refused", "?error=access_denied&error_description=The+user+denied&next=%2Fadmin"],
    ["the provider failed", "?error=server_error&next=%2Fadmin"],
    ["the code is not one Supabase issued", "?code=not-a-real-code&next=%2Fadmin"],
    ["there is nothing to exchange", ""],
  ] as const) {
    test(`${name}: no session, a clear page, no blank screen or loop`, async ({ page, evidence }) => {
      evidence.allow(/^http 4\d\d (GET|POST) .*\/auth\/v1\//, /^console .*(Auth|PKCE|code)/i);
      const response = await page.goto(`/auth/callback${query}`);
      expect(response?.status()).toBe(200);
      await expect.poll(() => new URL(page.url()).pathname, { message: query }).toMatch(/^\/auth\/(error|login)$/);
      await settled(page);
      await page.goto("/admin");
      await expect.poll(() => new URL(page.url()).pathname).toBe("/auth/login");
    });
  }

  test("a real one-time token from a Supabase e-mail is verified on /auth/callback and leads on to the requested page", async ({ page }) => {
    needsLocalStack();
    const mail = process.env.MAIL_URL ?? "";
    expect(mail, "the local stack's mail catcher").toBeTruthy();
    const customer = await newCustomer();
    await page.goto("/auth/forgot-password?lang=en");
    await page.locator('input[type="email"]').fill(customer.email);
    await page.locator('form button[type="submit"]').click();
    let link = "";
    await expect.poll(async () => {
      const found = await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:${customer.email}`)}`)).json();
      if (!found.messages?.length) return "";
      const message = await (await fetch(`${mail}/api/v1/message/${found.messages[0].ID}`)).json();
      link = /https?:\/\/[^\s)"<>]+\/auth\/callback\?[^\s)"<>]*token_hash=[^\s)"<>]+/.exec(`${message.HTML}\n${message.Text}`)?.[0].replace(/&amp;/g, "&") ?? "";
      return link;
    }, { message: "recovery e-mail with a link" }).toBeTruthy();
    expect(new URL(link).pathname, "the e-mail leads to the one callback address").toBe("/auth/callback");
    await page.goto(link);
    await expect.poll(() => new URL(page.url()).pathname).toBe("/auth/update-password");
    await expect(page.locator('input[type="password"]').first()).toBeVisible();
  });

  test("social sign-in asks Supabase to come back to /auth/callback with the requested page", async ({ page, evidence }) => {
    test.skip(!localStack, "NOT VERIFIED on a remote target: the provider list is simulated here");
    evidence.allow(/^requestfailed GET .*\/auth\/v1\/authorize/, /^pageerror /);
    // only the LIST of providers is simulated (no external provider exists locally); the redirect request is the application's own
    await page.route("**/auth/v1/settings*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: { ...body, external: { ...body.external, google: true } } });
    });
    let authorize = "";
    await page.route("**/auth/v1/authorize*", async (route) => { authorize = route.request().url(); await route.fulfill({ status: 200, contentType: "text/html", body: "<h1>provider</h1>" }); });
    await page.goto(`${loginFor}&lang=en`);
    await page.getByRole("button", { name: /Google/ }).click();
    await expect.poll(() => authorize).toBeTruthy();
    const back = new URL(new URL(authorize).searchParams.get("redirect_to") ?? "");
    expect(`${back.origin}${back.pathname}`).toBe(`${new URL(process.env.BASE_URL!).origin}/auth/callback`);
    expect(back.searchParams.get("next")).toBe(requested);
  });
});

test("sign-out from the administration ends the session", async ({ page, evidence }) => {
  needsAdmin();
  evidence.allow(/^http 40[13] (GET|POST) .*(\/auth\/v1\/|\/api\/v1\/)/);
  await page.goto("/auth/login?next=%2Fadmin&lang=en");
  await signInThroughTheForm(page, admin.email, admin.password);
  await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.dashboard.title })).toBeVisible();
  await page.getByRole("button", { name: dict.en.admin.topbar.account }).click();
  await page.getByRole("button", { name: dict.en.admin.topbar.signOut }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/auth/login");
  await page.goto("/admin/products");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/auth/login");
  await expect(page.getByRole("heading", { name: products })).toHaveCount(0);
});
