/**
 * Sign-in navigation with the SERVICE WORKER IN CONTROL, on the static host's real routing, with REAL Supabase PKCE codes and the REAL API (staff member).
 * Regression suite for the dev.anadepot.com incident of 2026-12-08 (docs/migration/report.md §0.7): the login URL, the OAuth callback and /admin were 404s
 * because the site was on a host that ignores `_redirects`; the worker only passed that 404 through. What this proves on a correct host:
 *   - /fr|ht/auth/login (with and without ?next=%2Fadmin), /fr/auth/callback and /fr/admin get the app shell (200) through the worker, on direct navigation,
 *     on refresh and from inside the app; an unknown page is still a real 404 with the localized not-found view (no soft 404);
 *   - a callback with a real PKCE `?code=` (GoTrue magic link: the same shape an OAuth provider round trip returns to `redirectTo`) and next=/admin ends on the
 *     administration in fr and ht, survives an immediate refresh, and the API confirms the staff member (/api/v1/me 200);
 *   - unsafe `next` values through the real callback stay on this site (/account); a missing `next` goes to /account;
 *   - an existing session opens /admin directly; an expired session whose refresh token was revoked is sent to sign in with next=/admin, no admin content.
 * Google's own screens cannot run here (no Google client): the code exchange, routing and worker behaviour after Google are what this covers.
 * Needs the full local stack (e2e/stack): WEB_URL (http://127.0.0.1:3100), SUPABASE_URL, SUPABASE_PUBLIC_KEY, MAIL_URL, API_URL, STAFF_EMAIL.
 * Usage: npm run e2e:oauth-callback
 */
import { createServerClient } from "@supabase/ssr";
import { chromium } from "@playwright/test";
import { assertLocalUrls, assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
import { domQuiet, emailWindowOpen, until } from "../support/wait.mjs";

assertLocalWeb();
assertLocalUrls(process.env, ["SUPABASE_URL", "MAIL_URL", "API_URL"]);
const WEB = process.env.WEB_URL, SB = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLIC_KEY, MAIL = process.env.MAIL_URL, STAFF = process.env.STAFF_EMAIL;
if (!KEY || !STAFF) { console.error("Set SUPABASE_PUBLIC_KEY and STAFF_EMAIL (local stack)."); process.exit(2); }

const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  [${String(extra).replace(/\s+/g, " ").replace(/code=[^&\s]+/g, "code=<redacted>").slice(0, 190)}]` : ""}`); };
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script error`, false, e.message.split("\n")[0]); } };
const NOT_FOUND = /Page introuvable|Nou pa jwenn paj sa a/;
const browser = await chromium.launch();

/** A context whose pages are controlled by the worker (as for anyone who has visited the site before). Records document answers and /me. */
async function controlledPage() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const docs = [], me = [];
  page.on("response", (r) => {
    if (r.request().resourceType() === "document" && r.url().startsWith(WEB)) docs.push({ path: new URL(r.url()).pathname + new URL(r.url()).search, status: r.status(), sw: r.fromServiceWorker() });
    if (/\/api\/v1\/me$/.test(new URL(r.url()).pathname)) me.push(r.status());
  });
  await page.goto(`${WEB}/fr`);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 20000 }).catch(async () => { await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 10000 }); });
  return { ctx, page, docs, me };
}
const settle = async (page) => { await page.waitForLoadState("networkidle").catch(() => {}); await domQuiet(page); };
const h1 = async (page) => ((await page.locator("h1").first().textContent({ timeout: 8000 }).catch(() => "")) ?? "").trim();
/** The localized not-found view (its title is a heading, not necessarily the page's h1). */
const notFoundShown = async (page) => page.getByRole("heading", { name: NOT_FOUND }).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
const lastDoc = (docs, prefix) => [...docs].reverse().find((d) => d.path.startsWith(prefix));

// ---- real PKCE codes from GoTrue (magic link), as in oauth-flows.mjs ------------------------------------------------------------------------------
async function mailsFor(to) { const l = await (await fetch(`${MAIL}/api/v1/messages?limit=200`)).json(); return (l.messages ?? []).filter((m) => (m.To ?? []).some((t) => t.Address === to)); }
async function magicLink(email, locale, next) {
  const jar = new Map();
  const client = createServerClient(SB, KEY, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (all) => all.forEach((c) => (c.value ? jar.set(c.name, c.value) : jar.delete(c.name))) }, cookieOptions: { sameSite: "lax", path: "/", secure: false } });
  const before = new Set((await mailsFor(email)).map((m) => m.ID));
  await emailWindowOpen(MAIL, email); // GoTrue's per-address frequency limit
  const redirect = `${WEB}/${locale}/auth/callback${next === null ? "" : `?next=${encodeURIComponent(next)}`}`;
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirect } });
  if (error) throw new Error("signInWithOtp failed: " + error.message);
  const mail = await until(async () => (await mailsFor(email)).find((m) => !before.has(m.ID)), { timeout: 16000, interval: 200 });
  if (!mail) throw new Error("no magic-link e-mail");
  const full = await (await fetch(`${MAIL}/api/v1/message/${mail.ID}`)).json();
  const link = [...(full.HTML ?? "").matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&")).find((h) => /\/auth\/v1\/verify/.test(h));
  return { link, cookies: [...jar].map(([name, value]) => ({ name, value, url: WEB, sameSite: "Lax" })) };
}

// ===================== 1. auth routes get the app shell through the worker (direct, refresh), unknown pages stay 404 ======================
await run("routes", async () => {
  const { ctx, page, docs } = await controlledPage();
  for (const path of ["/fr/auth/login", "/fr/auth/login?next=%2Fadmin", "/ht/auth/login", "/ht/auth/login?next=%2Fadmin"]) {
    for (const how of ["direct", "refresh"]) {
      if (how === "direct") await page.goto(`${WEB}${path}`); else await page.reload();
      await settle(page);
      const d = lastDoc(docs, path.split("?")[0]);
      const heading = await h1(page);
      check(`${how} ${path}: 200 app shell through the service worker, the sign-in form renders, the query is kept`, d?.status === 200 && d.sw === true && !NOT_FOUND.test(heading) && (await page.locator('main input[type="password"]').count()) === 1 && page.url() === `${WEB}${path}`, `${d?.status} sw=${d?.sw} h1=${heading} url=${page.url()}`);
    }
  }
  await page.goto(`${WEB}/fr/auth/callback`); await settle(page);
  check("/fr/auth/callback without a code: app shell (200, through the worker), handled by the app (ends on /fr/auth/error), never the not-found view", lastDoc(docs, "/fr/auth/callback")?.status === 200 && /\/fr\/auth\/error/.test(page.url()) && !NOT_FOUND.test(await h1(page)), page.url());
  await page.goto(`${WEB}/fr/admin`); await settle(page, 1200);
  const u = new URL(page.url());
  check("/fr/admin signed out: app shell (200), then the gate sends to /fr/auth/login with next=/admin (decoded correctly)", lastDoc(docs, "/fr/admin")?.status === 200 && u.pathname === "/fr/auth/login" && u.searchParams.get("next") === "/admin", page.url());
  for (const path of ["/fr/auth/does-not-exist", "/ht/nothing-here"]) {
    await page.goto(`${WEB}${path}`); await settle(page);
    const d = lastDoc(docs, path);
    check(`unknown ${path} stays a REAL 404 (through the worker) with the localized not-found view (no soft 404)`, d?.status === 404 && d.sw === true && (await notFoundShown(page)), `${d?.status} sw=${d?.sw}`);
  }
  await page.goto(`${WEB}/fr`); await settle(page);
  await page.locator('footer a[href$="/admin"]').first().click();
  await page.waitForURL(/\/fr\/auth\/login\?next=%2Fadmin$/, { timeout: 15000 }).catch(() => {});
  await page.locator('main input[type="password"]').waitFor({ timeout: 8000 }).catch(() => {});
  check("from another page of the app (footer link to /admin): the sign-in page with next=/admin renders", /\/fr\/auth\/login\?next=%2Fadmin$/.test(page.url()) && (await page.locator('main input[type="password"]').count()) === 1, page.url());
  await ctx.close();
});

// ===================== 2. the callback with a real PKCE code and next=/admin, fr and ht, then refresh ======================
let staffCtx;
await run("callback to admin", async () => {
  for (const loc of ["fr", "ht"]) {
    const { ctx, page, docs, me } = await controlledPage();
    const m = await magicLink(STAFF, loc, "/admin");
    await ctx.addCookies(m.cookies);
    await page.goto(m.link);
    await page.waitForURL(new RegExp(`/${loc}/admin/dashboard`), { timeout: 20000 }).catch(() => {});
    await settle(page, 1200);
    const cb = lastDoc(docs, `/${loc}/auth/callback`);
    check(`${loc}: the callback (real PKCE code, next=/admin) is served the app shell through the worker (200) and ends on /${loc}/admin/dashboard; the API confirms the staff member`, cb?.status === 200 && cb.sw === true && new URL(page.url()).pathname === `/${loc}/admin/dashboard` && me.includes(200) && !NOT_FOUND.test(await h1(page)), `${cb?.status} sw=${cb?.sw} ${page.url()} me=${me.join(",")}`);
    await page.reload(); await settle(page, 1200);
    check(`${loc}: refresh right after the callback keeps the session and the administration`, new URL(page.url()).pathname === `/${loc}/admin/dashboard` && lastDoc(docs, `/${loc}/admin/dashboard`)?.status === 200 && !NOT_FOUND.test(await h1(page)), page.url());
    const replay = docs.filter((d) => d.path.includes("code=")).length;
    check(`${loc}: the one-time code left the address bar (history replaced) and was requested once`, !page.url().includes("code=") && replay === 1, `code documents: ${replay}`);
    if (loc === "fr") staffCtx = { ctx, page }; else await ctx.close();
  }
});

// ===================== 3. existing session; expired + revoked session ======================
await run("sessions", async () => {
  if (!staffCtx) throw new Error("no signed-in context from section 2");
  const { ctx, page } = staffCtx;
  await page.goto(`${WEB}/fr/admin`); await settle(page, 1200);
  check("existing session: /fr/admin opens the administration directly (no sign-in detour)", new URL(page.url()).pathname === "/fr/admin/dashboard", page.url());
  await page.goto(`${WEB}/fr/auth/login?next=%2Fadmin`); await settle(page);
  check("existing session: the sign-in URL itself still loads (200, no not-found)", !NOT_FOUND.test(await h1(page)), await h1(page));
  // expire: revoke every refresh token of this session server-side, then mark the stored access token as expired so the client must refresh
  const cookies = (await ctx.cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  const session = JSON.parse(Buffer.from(cookies.map((c) => c.value).join("").replace(/^base64-/, ""), "base64url").toString());
  const out = await fetch(`${SB}/auth/v1/logout?scope=global`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${session.access_token}` } });
  session.expires_at = Math.floor(Date.now() / 1000) - 60;
  const value = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  const base = cookies[0].name.replace(/\.\d+$/, "");
  await ctx.clearCookies({ name: new RegExp(`^${base}(\\.\\d+)?$`) });
  const parts = value.match(/.{1,3180}/g);
  await ctx.addCookies(parts.map((v, i) => ({ name: parts.length > 1 ? `${base}.${i}` : base, value: v, url: WEB, sameSite: "Lax" })));
  await page.goto(`${WEB}/fr/admin`); await settle(page, 2500);
  const u = new URL(page.url());
  check("expired session (refresh token revoked): /fr/admin sends to sign in with next=/admin and shows no administration", out.status === 204 && u.pathname === "/fr/auth/login" && u.searchParams.get("next") === "/admin" && !/Tableau de bord/.test(await page.locator("body").innerText()), `${out.status} ${page.url()}`);
  await ctx.close();
});

// ===================== 4. unsafe or missing `next` through the REAL callback ======================
await run("next validation", async () => {
  for (const next of ["https://evil.example/steal", "//evil.example/steal", "/\\evil.example", "javascript:alert(1)", null]) {
    const { ctx, page } = await controlledPage();
    const m = await magicLink(STAFF, "fr", next);
    await ctx.addCookies(m.cookies);
    await page.goto(m.link);
    await page.waitForURL(/\/fr\/account/, { timeout: 20000 }).catch(() => {});
    await settle(page);
    const u = new URL(page.url());
    check(`callback with next=${next === null ? "(missing)" : JSON.stringify(next)} stays on this site and goes to /fr/account`, u.origin === new URL(WEB).origin && u.pathname === "/fr/account", page.url());
    await ctx.close();
  }
});

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
