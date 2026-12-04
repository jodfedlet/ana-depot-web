/**
 * AUTH CALLBACK browser suite against a LOCAL Supabase stack (real GoTrue, real PKCE codes and e-mail token hashes read from Mailpit). The static callback page
 * exchanges a ONE-TIME code in the browser: this checks that it does so exactly once, and what refresh, history, reuse, a second tab and an interrupted
 * exchange do. The API behind the app is whatever the build points at (these checks do not depend on it).
 *
 * Required environment (all local, explicit): WEB_URL (the built static export; its origin must be in the project's redirect allow-list), SUPABASE_URL,
 * SUPABASE_PUBLIC_KEY, MAIL_URL (Mailpit). It creates throwaway users named callback-<timestamp>-*@example.com. Usage: npm run e2e:callback
 */
import fs from "node:fs";
import os from "node:os";
import { createServerClient } from "@supabase/ssr";
import { chromium } from "playwright-core";

import { assertLocalUrls, assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
assertLocalWeb();
assertLocalUrls(process.env, ["SUPABASE_URL", "MAIL_URL"]);
const WEB = process.env.WEB_URL, SB = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLIC_KEY, MAIL = process.env.MAIL_URL;
if (!KEY) { console.error("Set SUPABASE_PUBLIC_KEY (the local publishable key)."); process.exit(2); }

const results = [];
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  CALLBACK: ${name}${extra !== "" ? `  [${String(extra).replace(/\s+/g, " ").replace(/code=[^&\s]+/g, "code=…").slice(0, 190)}]` : ""}`); };
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script error`, false, e.message.split("\n")[0]); } };
const pw = `${os.homedir()}/.cache/ms-playwright`;
const exe = process.env.CHROMIUM_PATH ?? `${pw}/${fs.readdirSync(pw).find((d) => d.startsWith("chromium-"))}/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = Date.now();
const settle = async (page) => { await page.waitForLoadState("networkidle").catch(() => {}); await sleep(900); };
const session = async (ctx) => {
  const cookies = (await ctx.cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  if (!cookies.length) return null;
  try { return JSON.parse(Buffer.from(cookies.map((c) => c.value).join("").replace(/^base64-/, ""), "base64url").toString()); } catch { return null; }
};
const emailOf = (s) => (s?.access_token ? JSON.parse(Buffer.from(s.access_token.split(".")[1], "base64url").toString()).email : null);

async function newContext() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const seen = { exchanges: [], verifications: [], errors: [] };
  ctx.on("request", (r) => {
    if (r.method() !== "POST") return;
    if (/\/auth\/v1\/token\?grant_type=pkce/.test(r.url())) seen.exchanges.push(r.url());
    if (/\/auth\/v1\/verify/.test(r.url())) seen.verifications.push(r.url());
  });
  ctx.on("weberror", (e) => seen.errors.push(e.error().message));
  return { ctx, seen };
}

// ---- Mailpit and a Node-side client that holds the PKCE verifier exactly as the browser would ------------------------------------------------
async function mailsFor(to) { const l = await (await fetch(`${MAIL}/api/v1/messages?limit=200`)).json(); return (l.messages ?? []).filter((m) => (m.To ?? []).some((t) => t.Address === to)).sort((a, b) => new Date(a.Created) - new Date(b.Created)); }
async function nthMail(to, n) { for (let i = 0; i < 40; i++) { const m = await mailsFor(to); if (m.length >= n) return (await fetch(`${MAIL}/api/v1/message/${m[n - 1].ID}`)).json(); await sleep(400); } throw new Error(`no mail ${n} for ${to}`); }
const links = (mail) => [...(mail.HTML ?? "").matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));
function jarClient() {
  const jar = new Map();
  const client = createServerClient(SB, KEY, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (all) => all.forEach((c) => (c.value ? jar.set(c.name, c.value) : jar.delete(c.name))) }, cookieOptions: { sameSite: "lax", path: "/", secure: false } });
  return { client, cookies: () => [...jar].map(([name, value]) => ({ name, value, url: WEB, sameSite: "Lax" })) };
}
const users = new Map();
async function signUp(tag) {
  const email = `callback-${stamp}-${tag}@example.com`;
  const { client } = jarClient();
  const { error } = await client.auth.signUp({ email, password: "Correct-horse-1", options: { emailRedirectTo: `${WEB}/fr/auth/callback?next=%2Faccount` } });
  if (error) throw new Error(`sign-up failed: ${error.message}`);
  users.set(email, 1);
  return { email, link: links(await nthMail(email, 1)).find((h) => /token_hash/.test(h)) };
}
async function confirmedUser(tag) {
  const user = await signUp(tag);
  const { ctx } = await newContext();
  const page = await ctx.newPage();
  await page.goto(user.link); await settle(page);
  await ctx.close();
  return user.email;
}
/** A REAL one-time PKCE code: the callback URL GoTrue redirects to for a magic link (the same shape an OAuth round trip returns), plus the verifier cookies. */
async function pkceCallback(email, next = "/account") {
  const { client, cookies } = jarClient();
  await sleep(1200);
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: `${WEB}/fr/auth/callback?next=${encodeURIComponent(next)}` } });
  if (error) throw new Error(`signInWithOtp failed: ${error.message}`);
  const n = (users.get(email) ?? 0) + 1;
  users.set(email, n);
  const verify = links(await nthMail(email, n)).find((h) => /\/auth\/v1\/verify/.test(h));
  const answer = await fetch(verify, { redirect: "manual" });
  const url = answer.headers.get("location");
  if (!url || !new URL(url).searchParams.get("code")) throw new Error("GoTrue did not answer with a code");
  return { url, cookies: cookies() };
}

const email = await confirmedUser("main");

await run("exchange once", async () => {
  const code = await pkceCallback(email, "/reservations");
  const { ctx, seen } = await newContext();
  await ctx.addCookies(code.cookies);
  const page = await ctx.newPage();
  await page.goto(`${WEB}/fr`); await settle(page); // something to go back to
  await page.goto(code.url);
  await page.waitForURL(/\/fr\/reservations$/, { timeout: 15000 }).catch(() => {});
  await settle(page);
  check("a real code is exchanged and the visitor lands on `next`", new URL(page.url()).pathname === "/fr/reservations" && emailOf(await session(ctx)) === email, page.url());
  check("exactly ONE token exchange was sent (no double consumption by the client library or a second effect run)", seen.exchanges.length === 1, seen.exchanges.length);
  await page.goBack(); await settle(page);
  check("Back does not return to the callback or replay the code", !page.url().includes("/auth/callback") && seen.exchanges.length === 1, page.url());
  await page.goForward(); await settle(page);
  await page.reload(); await settle(page);
  check("refresh after landing keeps the session and exchanges nothing", emailOf(await session(ctx)) === email && seen.exchanges.length === 1);
  await page.goto(`${WEB}/fr/account`); await settle(page);
  check("the session restored after a full load opens the protected account page", new URL(page.url()).pathname === "/fr/account", page.url());
  await page.goto(code.url); await settle(page);
  check("opening the used callback URL again shows the failure page and leaves the existing session intact", /\/fr\/auth\/error\?reason=oauth/.test(page.url()) && emailOf(await session(ctx)) === email, page.url());
  check("no uncaught page error", seen.errors.length === 0, seen.errors.join(" | "));
  await ctx.close();
});

await run("two tabs", async () => {
  const code = await pkceCallback(email);
  const { ctx, seen } = await newContext();
  await ctx.addCookies(code.cookies);
  const [a, b] = [await ctx.newPage(), await ctx.newPage()];
  await Promise.all([a.goto(code.url), b.goto(code.url)]);
  await Promise.all([settle(a), settle(b)]);
  await sleep(1500);
  const paths = [a, b].map((p) => new URL(p.url()).pathname);
  check("the same callback opened twice at once: one signed-in session, each tab on the destination or the failure page", emailOf(await session(ctx)) === email && paths.every((p) => p === "/fr/account" || p === "/fr/auth/error"), paths.join(" , "));
  const c = await ctx.newPage(); await c.goto(`${WEB}/fr/account`); await settle(c);
  check("a third tab is signed in afterwards", new URL(c.url()).pathname === "/fr/account", c.url());
  check("no uncaught page error", seen.errors.length === 0, seen.errors.join(" | "));
  await ctx.close();
});

await run("refresh during the exchange", async () => {
  const code = await pkceCallback(email);
  const { ctx } = await newContext();
  await ctx.addCookies(code.cookies);
  const page = await ctx.newPage();
  let held = 0;
  // the server receives the first exchange, but its answer never reaches the page before the visitor presses refresh
  await ctx.route(/\/auth\/v1\/token\?grant_type=pkce/, async (route) => {
    if (held++ === 0) { await route.fetch().catch(() => null); await sleep(3000); return route.abort().catch(() => {}); }
    return route.continue();
  });
  await page.goto(code.url);
  await sleep(800);
  await page.reload().catch(() => {});
  await settle(page); await sleep(2500);
  const s = await session(ctx), p = new URL(page.url()).pathname;
  check("a refresh that interrupts the exchange ends in a clear state: signed in, or the failure page without a session (never stuck, never half signed in)", (p === "/fr/account" && emailOf(s) === email) || (p === "/fr/auth/error" && s === null) || (p === "/fr/auth/login" && s === null), `${p} session=${!!s}`);
  const again = await pkceCallback(email);
  await ctx.clearCookies(); await ctx.addCookies(again.cookies);
  await page.goto(again.url); await settle(page);
  check("a new link then signs in normally", new URL(page.url()).pathname === "/fr/account" && emailOf(await session(ctx)) === email, page.url());
  await ctx.close();
});

await run("e-mail token hash", async () => {
  const user = await signUp("hash");
  const { ctx, seen } = await newContext();
  const page = await ctx.newPage();
  await page.goto(user.link);
  await page.waitForURL(/\/fr\/account$/, { timeout: 15000 }).catch(() => {});
  await settle(page);
  check("a sign-up verification link signs in and lands on the account", new URL(page.url()).pathname === "/fr/account" && emailOf(await session(ctx)) === user.email, page.url());
  check("the token hash was verified exactly once", seen.verifications.length === 1, seen.verifications.length);
  await page.reload(); await settle(page);
  check("refresh keeps the session without verifying again", seen.verifications.length === 1 && emailOf(await session(ctx)) === user.email);
  await ctx.close();
  const fresh = await newContext();
  const other = await fresh.ctx.newPage();
  await other.goto(user.link); await settle(other);
  check("the used link in another browser: failure page (reason=verify), no session", /reason=verify/.test(other.url()) && (await session(fresh.ctx)) === null, other.url());
  await fresh.ctx.close();
});

await run("recovery", async () => {
  const { client } = jarClient();
  await sleep(1200);
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${WEB}/fr/auth/callback?next=%2Fauth%2Fupdate-password` });
  if (error) throw new Error(error.message);
  const n = users.get(email) + 1; users.set(email, n);
  const link = links(await nthMail(email, n)).find((h) => /token_hash/.test(h));
  const { ctx, seen } = await newContext();
  const page = await ctx.newPage();
  await page.goto(link);
  await page.waitForURL(/\/fr\/auth\/update-password$/, { timeout: 15000 }).catch(() => {});
  await settle(page);
  check("a recovery link opens the new-password screen with a recovery session", new URL(page.url()).pathname === "/fr/auth/update-password" && emailOf(await session(ctx)) === email && seen.verifications.length === 1, page.url());
  await page.locator('main input[type="password"]').first().fill("Another-horse-2");
  await page.locator("main form button[type=submit]").click();
  await page.waitForURL(/\/fr\/account$/, { timeout: 15000 }).catch(() => {});
  check("the new password is accepted", new URL(page.url()).pathname === "/fr/account", page.url());
  const sign = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "Another-horse-2" }) });
  check("and Supabase accepts it", sign.status === 200, sign.status);
  await ctx.close();
});

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\nCALLBACK: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
