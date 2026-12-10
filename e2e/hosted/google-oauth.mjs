#!/usr/bin/env node
/**
 * HOSTED DEVELOPMENT ACCEPTANCE: the REAL Google sign-in on a deployed site (e.g. https://dev.anadepot.com). Owner-run, interactive, READ-ONLY.
 * Why manual: Google's consent screen needs a real Google account and cannot be automated honestly. Everything around it is checked automatically:
 *   1. the sign-in page is served by the host (200, app shell, CSP) and shows the Google button;
 *   2. the click goes to the hosted Supabase /auth/v1/authorize with provider=google, a S256 PKCE challenge and this site's /<locale>/auth/callback as redirect_to;
 *   3. (YOU sign in with Google in the opened window)
 *   4. the browser comes back to /<locale>/auth/callback?code=… and the host serves the app shell there (the incident of 2026-12-09: Render answered 404);
 *   5. the code is exchanged: the page leaves the callback for `next` (/admin or /account), a Supabase session exists;
 *   6. the app's GET /api/v1/me goes DIRECTLY to the API origin with a bearer token and answers 200; with EXPECT=staff, `staff` is true and the dashboard renders;
 *      with EXPECT=customer, `staff` is false and /admin shows "access refused" (a Google account without a staff row never gets administration).
 * Nothing is written: no data, no account change. No token, code or cookie value is printed (only presence and status codes).
 *
 *   HOSTED_URL=https://dev.anadepot.com EXPECT=staff LOCALE=ht node e2e/hosted/google-oauth.mjs
 *   (EXPECT=staff|customer, LOCALE=fr|ht; Chromium opens HEADED; you have 5 minutes for the Google screens)
 * Exit 0: every step verified. 1: a step failed (the report says which). 2: not run (bad arguments).
 */
import { createHash } from "node:crypto";
import { chromium } from "playwright-core";

const SITE = (process.env.HOSTED_URL ?? "").replace(/\/+$/, "");
const EXPECT = process.env.EXPECT ?? "";
// METHOD=email: the owner types the e-mail and password into the headed browser (this script never reads, fills or stores them). Running once with
// METHOD=google and once with METHOD=email for the SAME person and comparing the printed identity fingerprint proves both sign-ins are ONE Supabase user.
const METHOD = process.env.METHOD ?? "google";
const LOCALE = process.env.LOCALE ?? "fr";
if (!/^https:\/\//.test(SITE) || !["staff", "customer"].includes(EXPECT) || !["fr", "ht"].includes(LOCALE) || !["google", "email"].includes(METHOD)) {
  console.error("Usage: HOSTED_URL=https://<deployed site> EXPECT=staff|customer LOCALE=fr|ht [METHOD=google|email] node e2e/hosted/google-oauth.mjs");
  process.exit(2);
}
const NEXT = EXPECT === "staff" ? "/admin" : "/account";
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  [${detail}]` : ""}`); };

const browser = await chromium.launch({ headless: false });
const ctx = await browser.newContext({ locale: "fr-FR" });
const page = await ctx.newPage();
const me = [];
const adminCalls = [];
// a one-way fingerprint of the Supabase user id (sha256, 12 hex): enough to compare two runs, never the id, e-mail or a token
const fingerprint = (id) => (id ? createHash("sha256").update(String(id)).digest("hex").slice(0, 12) : null);
page.on("response", async (r) => {
  const u = new URL(r.url());
  if (u.pathname === "/api/v1/me" && r.request().method() === "GET") {
    const body = await r.json().catch(() => null);
    me.push({ origin: u.origin, status: r.status(), bearer: /^Bearer \S+/.test(r.request().headers()["authorization"] ?? ""), staff: body?.staff ?? null, permissions: Array.isArray(body?.permissions) ? body.permissions.length : null, user: fingerprint(body?.userId) });
  }
  if (u.pathname.startsWith("/api/v1/admin/") && r.request().method() === "GET") adminCalls.push({ origin: u.origin, path: u.pathname, status: r.status(), bearer: /^Bearer \S+/.test(r.request().headers()["authorization"] ?? "") });
});

try {
  const login = await page.goto(`${SITE}/auth/login?next=${encodeURIComponent(NEXT)}&lang=${LOCALE}`);
  const html = (await login?.text()) ?? "";
  check("1. the sign-in page is served by the host (200, app shell, CSP header)", login?.status() === 200 && html.includes('<div id="root"') && !!login?.headers()["content-security-policy"], `status ${login?.status()}`);
  const google = page.getByRole("button", { name: /Google/ });
  await google.waitFor({ timeout: 20_000 });
  check("1b. the Google button is offered", true);

  if (METHOD === "email") {
    console.log("\n>>> Sign in with the e-mail and password in the browser window (5 minutes). The script does not read them.\n");
    await page.waitForURL((u) => u.pathname.startsWith(`/${LOCALE}${NEXT}`), { timeout: 5 * 60_000 });
  } else {
  const authorize = page.waitForRequest((r) => r.url().includes("/auth/v1/authorize"), { timeout: 20_000 });
  await google.click();
  const a = new URL((await authorize).url());
  const redirectTo = a.searchParams.get("redirect_to") ?? "";
  check("2. hosted Supabase authorize: provider=google, S256 challenge, this site's callback", a.searchParams.get("provider") === "google" && a.searchParams.get("code_challenge_method")?.toLowerCase() === "s256" && redirectTo.startsWith(`${SITE}/${LOCALE}/auth/callback`), `redirect_to path ${new URL(redirectTo || SITE).pathname}`);

  console.log("\n>>> Complete the Google sign-in in the browser window (5 minutes) ...\n");
  const callback = await page.waitForResponse((r) => r.url().startsWith(`${SITE}/${LOCALE}/auth/callback`) && r.request().resourceType() === "document", { timeout: 5 * 60_000 });
  check("4. back on /<locale>/auth/callback: the host serves the app shell (not a 404)", callback.status() === 200 && (await callback.text()).includes('<div id="root"'), `status ${callback.status()}`);

  await page.waitForURL((u) => !u.pathname.includes("/auth/callback"), { timeout: 30_000 });
  }
  const landed = new URL(page.url()).pathname;
  check(`5. the code was exchanged and the app went to next (${NEXT})`, landed.startsWith(`/${LOCALE}${NEXT}`), landed);
  const hasSession = (await ctx.cookies()).some((c) => /^sb-.*-auth-token/.test(c.name));
  check("5b. a Supabase session cookie exists (value not shown)", hasSession);

  await page.waitForLoadState("networkidle");
  const m = me.at(-1);
  check("6. GET /api/v1/me went directly to the API (not this site) with a bearer token, 200", !!m && m.origin !== new URL(SITE).origin && m.bearer && m.status === 200, m ? `origin ${m.origin}, status ${m.status}` : "no /me call seen");
  if (EXPECT === "staff") {
    check(`6b. the API resolves this ${METHOD} identity to a staff member with permissions`, m?.staff === true && m?.permissions > 0, `staff=${m?.staff}, permissions=${m?.permissions}`);
    await page.goto(`${SITE}/${LOCALE}/admin/dashboard`);
    check("6c. refresh/direct /admin/dashboard renders the administration", await page.getByRole("heading", { level: 1 }).filter({ hasText: /Tableau de bord|Tablo bò/ }).isVisible({ timeout: 20_000 }).catch(() => false));
    await page.waitForLoadState("networkidle");
    check("6d. Spring Boot authorizes the staff API: the dashboard's /api/v1/admin/* reads went to the API with a bearer token and none was refused", adminCalls.length > 0 && adminCalls.every((c) => c.origin !== new URL(SITE).origin && c.bearer && c.status === 200), adminCalls.map((c) => `${c.path} ${c.status}`).join(", ") || "no admin call seen");
  } else {
    check(`6b. the API resolves this ${METHOD} identity to NO staff membership`, m?.staff === false, `staff=${m?.staff}`);
    await page.goto(`${SITE}/${LOCALE}/admin`);
    check("6c. /admin is refused (no administration content)", await page.getByText(/Accès refusé|Aksè refize/).first().isVisible({ timeout: 20_000 }).catch(() => false));
    check("6d. the browser made no /api/v1/admin/* request for a customer", adminCalls.length === 0, adminCalls.map((c) => `${c.path} ${c.status}`).join(", "));
  }
  console.log(`\nidentity fingerprint (sha256 of the Supabase user id, 12 hex; compare the METHOD=google and METHOD=email runs): ${m?.user ?? "none"}`);
} catch (e) {
  check("the journey completed", false, String(e).split("\n")[0].slice(0, 200));
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `; FAILED: ${failed.map((f) => f.name).join(" | ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
