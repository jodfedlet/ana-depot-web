/**
 * APPLICATION-CONTEXT suite against REAL infrastructure (nothing in the auth path is mocked): a LOCAL Supabase stack (real GoTrue, e-mails read from Mailpit), the real Spring Boot API
 * (real JWT validation through the JWKS, real staff table, a throwaway PostgreSQL) and the built web app (`npm run serve:e2e`: the static build on the production static host).
 *
 * It proves, with real tokens: GET /api/v1/me is the application context (profile, preferences, account status, capabilities) and never trusts the token's user-editable metadata;
 * the preferred currency is stored by the API (a brand-new session of the same person sees it); a store owner can suspend / reactivate an account and the API enforces it on the next
 * request; and the web interface loads that context ONCE per signed-in user, shows the backend's profile in the header, offers the account area only when the context is active,
 * makes no account request for a suspended account, and makes no request at all for a guest. It is NOT a test of a hosted Supabase project.
 *
 * Required environment (all local and explicit): WEB_URL, API_URL, SUPABASE_URL, SUPABASE_PUBLIC_KEY (the local publishable key), MAIL_URL (Mailpit),
 * OWNER_EMAIL / OWNER_PASSWORD (a REAL Supabase user already confirmed, whose token carries app_metadata.roles = ["admin"]).
 * It creates throwaway users named app-context-<timestamp>-*@example.com. Usage: node e2e/real-supabase/app-context.mjs   (or: npm run e2e:app-context)
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";

import { assertLocalUrls, assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
import { domQuiet, until } from "../support/wait.mjs";
assertLocalWeb();
assertLocalUrls(process.env, ["SUPABASE_URL", "MAIL_URL", "API_URL"]);
const WEB = process.env.WEB_URL, API = process.env.API_URL.replace(/\/+$/, ""), SB = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLIC_KEY, MAIL = process.env.MAIL_URL;
const { OWNER_EMAIL, OWNER_PASSWORD } = process.env;
if (!KEY || !OWNER_EMAIL || !OWNER_PASSWORD) { console.error("Set SUPABASE_PUBLIC_KEY, OWNER_EMAIL and OWNER_PASSWORD (see the header of this file)."); process.exit(2); }

const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  [${String(extra).replace(/\s+/g, " ").slice(0, 170)}]` : ""}`); };
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script error`, false, e.message.split("\n")[0]); } };
const stamp = Date.now();
const PW = "Correct-horse-1";

// ---- Supabase (real GoTrue) over HTTP ------------------------------------------------------------------------------------------------------
const gotrue = (path, body) => fetch(`${SB}/auth/v1${path}`, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify(body) });
async function mailsFor(to) {
  const list = await (await fetch(`${MAIL}/api/v1/messages?limit=200`)).json();
  return (list.messages ?? []).filter((m) => (m.To ?? []).some((t) => t.Address === to));
}
async function confirmLinkOf(to) {
  const params = await until(async () => {
    const [m] = await mailsFor(to);
    if (!m) return null;
    const full = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json();
    const href = (/href="([^"]*token_hash[^"]*)"/.exec(full.HTML ?? "") ?? [])[1]?.replaceAll("&amp;", "&");
    return href ? new URLSearchParams(href.slice(href.indexOf("token_hash"))) : null;
  }, { timeout: 15000, interval: 200 });
  if (params) return params;
  throw new Error(`no confirmation e-mail for ${to}`);
}
/** A confirmed user with a password, created the real way (sign-up, then the e-mailed one-time token). `data` is the user-editable metadata. */
async function createUser(tag, data = {}) {
  const email = `app-context-${stamp}-${tag}@example.com`;
  const up = await gotrue("/signup", { email, password: PW, data });
  if (!up.ok) throw new Error(`sign-up ${up.status}`);
  const link = await confirmLinkOf(email);
  const verified = await gotrue("/verify", { type: link.get("type") ?? "signup", token_hash: link.get("token_hash") });
  if (!verified.ok) throw new Error(`verify ${verified.status}`);
  return { email };
}
/** A NEW session (new tokens) for the user: what another device or a later visit gets. */
async function tokenFor(email, password = PW) {
  const r = await gotrue("/token?grant_type=password", { email, password });
  if (!r.ok) throw new Error(`password grant ${r.status}`);
  const j = await r.json();
  return { access: j.access_token, id: j.user.id };
}

// ---- the API (real, validating real tokens) ------------------------------------------------------------------------------------------------
async function api(method, path, token, body) {
  const r = await fetch(`${API}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, json };
}

// ---- browser ---------------------------------------------------------------------------------------------------------------------------------
const base = (process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${os.homedir()}/.cache/ms-playwright`);
const exe = process.env.CHROMIUM_PATH ?? `${base}/${fs.readdirSync(base).find((d) => d.startsWith("chromium-"))}/${process.arch === "arm64" ? "chrome-linux-arm64" : "chrome-linux64"}/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const body = (page) => page.locator("body").innerText();
async function newPage() {
  const ctx = await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const calls = [];   // every request the page makes to the API: "GET /api/v1/me"
  page.on("request", (r) => { if (r.url().startsWith(API)) calls.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  return { ctx, page, calls };
}
const count = (calls, line) => calls.filter((c) => c === line).length;
/** Requests recorded after `mark` (a full document load starts a new in-memory context, so /me is asked once per document, not once per visit). */
const since = (calls, mark) => calls.slice(mark);
async function settle(page) { await page.waitForLoadState("networkidle").catch(() => {}); await domQuiet(page); }
async function signIn(page, email, password = PW) {
  await page.goto(`${WEB}/auth/login`); await settle(page);
  await page.waitForFunction(() => Object.keys(document.querySelector("main form input")).some((k) => k.startsWith("__reactProps")), null, { timeout: 8000 }).catch(() => {});
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").first().fill(password);
  await page.locator("main form button[type=submit]").first().click();
  await page.waitForURL((u) => !u.pathname.includes("/auth/login"), { timeout: 15000 });
  await settle(page);
}

// ============================ users ============================
const metadata = { full_name: "Marie Metadata", role: "OWNER", staff: true, avatar_url: "https://evil.example/x.png" };   // everything here is user-editable
let customer, owner;
await run("setup", async () => {
  customer = await createUser("customer", metadata);
  owner = { email: OWNER_EMAIL };
  check("a customer was created through real Supabase sign-up + e-mailed confirmation (user metadata includes a forged role / staff / avatar)", true, customer.email);
});
if (!customer) { await browser.close(); process.exit(1); }

// ============================ A. the API's context, real tokens ============================
await run("A. context over HTTP", async () => {
  check("no token -> 401", (await api("GET", "/api/v1/me", null)).status === 401);
  check("a garbage token -> 401", (await api("GET", "/api/v1/me", "not.a.token")).status === 401);
  const t1 = await tokenFor(customer.email);
  const me = (await api("GET", "/api/v1/me", t1.access)).json;
  check("customer context: id and e-mail from the verified token, ACTIVE, no staff", me.userId === t1.id && me.email === customer.email && me.accountStatus === "ACTIVE" && me.staff === false && me.permissions.length === 0 && me.role === null, JSON.stringify({ staff: me.staff, status: me.accountStatus }));
  check("forged metadata (role OWNER, staff true) grants nothing: no ADMINISTRATION capability", !me.capabilities.includes("ADMINISTRATION") && me.capabilities.includes("RESERVE"), me.capabilities.join(","));
  check("the provider name is only a DISPLAY fallback; a picture from a host the API does not list is dropped", me.profile.displayName === "Marie Metadata" && me.profile.avatarUrl === null && me.profile.complete === false, JSON.stringify(me.profile));
  check("no preference yet", me.preferences.currency === null && me.preferences.locale === null);
  check("an invalid currency is refused with field errors (422)", (await api("PUT", "/api/v1/me/preferences", t1.access, { currency: "EUR", locale: "en" })).status === 422);
  const put = await api("PUT", "/api/v1/me/preferences", t1.access, { currency: "USD", status: "SUSPENDED" });
  check("preferred currency stored by the API (the body cannot carry a status)", put.status === 200 && put.json.currency === "USD");
  const t2 = await tokenFor(customer.email);   // a NEW session: another device
  const me2 = (await api("GET", "/api/v1/me", t2.access)).json;
  check("a brand-new session of the same person gets the stored preference and is still ACTIVE", me2.preferences.currency === "USD" && me2.accountStatus === "ACTIVE");
  const ownerTok = await tokenFor(owner.email, OWNER_PASSWORD);
  const ownerMe = (await api("GET", "/api/v1/me", ownerTok.access)).json;
  check("the owner (provisioned in OUR staff table) gets staff, role OWNER and the ADMINISTRATION capability", ownerMe.staff === true && ownerMe.role === "OWNER" && ownerMe.capabilities.includes("ADMINISTRATION"));
});

// ============================ B. the interface ============================
await run("B. interface, guest", async () => {
  const { ctx, page, calls } = await newPage();
  await page.goto(`${WEB}/`); await settle(page);
  check("a guest's home page makes NO account request", calls.filter((c) => c.includes("/api/v1/me")).length === 0, calls.join(" | "));
  check("a guest still sees the sign-in link (guest shopping unchanged)", /connexion|se connecter/i.test(await body(page)));
  await ctx.close();
});

await run("B. interface, signed-in customer", async () => {
  const { ctx, page, calls } = await newPage();
  await signIn(page, customer.email);
  const load = calls.length;
  await page.goto(`${WEB}/account`); await settle(page);
  const loaded = since(calls, load);
  check("after a full page load there is exactly ONE GET /api/v1/me", count(loaded, "GET /api/v1/me") === 1, loaded.filter((c) => c.includes("/me")).join(" | "));
  check("the header shows the BACKEND's profile name (here the provider-name fallback), not a placeholder", (await body(page)).includes("Compte de Marie Metadata"));
  check("the picture from an unlisted host is never loaded", (await page.locator("header img").count()) === 0);
  // navigate inside the app: the context is reused, not asked again
  const browsing = calls.length;
  await page.getByRole("link", { name: /^profil$/i }).first().click(); await settle(page);
  await page.getByRole("link", { name: /^commandes$/i }).first().click(); await settle(page);
  check("moving between account pages does not ask for the context again", count(since(calls, browsing), "GET /api/v1/me") === 0, since(calls, browsing).join(" | "));
  // A request still leaving the previous document can land in this slice; the document under test is the one whose GET /me is last.
  const contextAt = loaded.lastIndexOf("GET /api/v1/me");
  check("the account pages loaded their own data only after the context said ACTIVE", contextAt >= 0 && loaded.indexOf("GET /api/v1/me/profile", contextAt) > contextAt, loaded.filter((c) => c.includes("/me")).join(" | "));
  const accountNav = page.locator("nav[aria-label='Sections du compte']");
  check("a customer is not offered the administration link in the account menu (the API remains the authorization boundary)", (await accountNav.locator("a[href$='/admin']").count()) === 0 && (await page.locator("footer a[href$='/admin']").count()) === 1);
  // profile -> name changes -> header follows without a reload
  await page.getByRole("link", { name: /^profil$/i }).first().click(); await settle(page);
  await page.locator("input[autocomplete=given-name]").fill("Marie");
  await page.locator("input[autocomplete=family-name]").fill("Joseph");
  await page.locator("input[type=tel]").fill("37111222");
  await page.getByRole("button", { name: /enregistrer/i }).first().click(); await settle(page);
  check("saving the profile refreshes the context: the header now shows the customer record's name", (await body(page)).includes("Compte de Marie Joseph"), (await body(page)).match(/Compte de [^\n]*/)?.[0]);
  // preferences
  check("the preferred-currency form is offered (capability EDIT_PREFERENCES), showing the stored USD", (await page.locator("main select").last().inputValue()) === "USD");
  await page.locator("main select").last().selectOption("HTG");
  await page.getByRole("button", { name: /enregistrer la préférence/i }).click(); await settle(page);
  check("changing it goes through the API (PUT /api/v1/me/preferences)", count(calls, "PUT /api/v1/me/preferences") === 1);
  const t3 = await tokenFor(customer.email);
  check("and a new session sees HTG", (await api("GET", "/api/v1/me", t3.access)).json.preferences.currency === "HTG");
  await page.reload(); await settle(page);
  check("after a reload the form shows what the API holds", (await page.locator("main select").last().inputValue()) === "HTG");

  // ---- suspension by the owner (real staff authorization) ----
  const ownerTok = await tokenFor(owner.email, OWNER_PASSWORD);
  const list = (await api("GET", `/api/v1/admin/customers?kind=REGISTERED&q=Joseph`, ownerTok.access)).json;
  const row = list.items.find((c) => c.email === customer.email) ?? list.items[0];
  const sus = await api("PUT", `/api/v1/admin/customers/${row.id}/account-status`, ownerTok.access, { status: "SUSPENDED" });
  check("the owner suspends the account", sus.status === 200 && sus.json.accountStatus === "SUSPENDED", String(sus.status));
  const mine = await tokenFor(customer.email);
  const refused = await api("GET", "/api/v1/me/profile", mine.access);
  check("the API now refuses the account's own endpoints (403 account_suspended) with a still-valid token", refused.status === 403 && refused.json?.code === "account_suspended", `${refused.status} ${refused.json?.code}`);
  check("the customer cannot lift it themselves (403)", (await api("PUT", `/api/v1/admin/customers/${row.id}/account-status`, mine.access, { status: "ACTIVE" })).status === 403);
  const before = calls.length;
  await page.goto(`${WEB}/account/profile`); await settle(page);
  const suspendedBody = await body(page);
  const after = calls.slice(before);
  check("the interface shows the suspension notice instead of the account", /compte est suspendu/i.test(suspendedBody) && !/Enregistrer la préférence/.test(suspendedBody));
  check("no account request was made for the suspended account (only the context)", after.filter((c) => c.includes("/api/v1/me")).every((c) => c === "GET /api/v1/me"), after.join(" | "));
  const react = await api("PUT", `/api/v1/admin/customers/${row.id}/account-status`, ownerTok.access, { status: "ACTIVE" });
  check("the owner reactivates it", react.status === 200 && react.json.accountStatus === "ACTIVE");
  await page.goto(`${WEB}/account/profile`); await settle(page);
  check("the account works again", /Enregistrer la préférence/.test(await body(page)));

  // ---- sign out ----
  await page.getByRole("button", { name: /se déconnecter/i }).first().click().catch(() => {});
  await page.waitForURL((u) => !u.pathname.includes("/account"), { timeout: 10000 }).catch(() => {});
  await settle(page);
  const afterOut = calls.length;
  await page.goto(`${WEB}/`); await settle(page);
  check("after sign-out the visitor is a guest again: no account request, sign-in link back", calls.slice(afterOut).filter((c) => c.includes("/api/v1/me")).length === 0 && /connexion|se connecter/i.test(await body(page)));
  await ctx.close();
});

await run("B. interface, owner", async () => {
  const { ctx, page, calls } = await newPage();
  await signIn(page, owner.email, OWNER_PASSWORD);
  const load = calls.length;
  await page.goto(`${WEB}/account`); await settle(page);
  check("the owner's account menu offers the administration (from the same single context request)", (await page.locator("nav[aria-label='Sections du compte'] a[href$='/admin']").count()) >= 1 && count(since(calls, load), "GET /api/v1/me") === 1, String(count(since(calls, load), "GET /api/v1/me")));
  await page.goto(`${WEB}/admin`); await settle(page);
  check("and the server-side admin gate lets the owner in", !/accès refusé|non autorisé/i.test(await body(page)) && /tableau de bord|dashboard/i.test(await body(page)), (await body(page)).slice(0, 80));
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
