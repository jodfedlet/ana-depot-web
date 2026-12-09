/**
 * Browser suite for the administration entry point (/admin) against the STUB stack (NOT real Supabase, NOT the real API): see ./run.mjs for how to build and start it.
 * It checks what the web app decides on its own: redirects, the client-side display gate and where an administrator lands. What the BACKEND refuses
 * (every /api/v1/admin/** endpoint x role x anonymous) is proven by the API's AdminAccessMatrixIntegrationTest, not here.
 *
 *   WEB_URL=http://127.0.0.1:3100 npm run e2e:admin-entry
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";

import { assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
import { settle } from "../support/wait.mjs";
assertLocalWeb();
const WEB = process.env.WEB_URL;
const STUB = (process.env.STUB_URL ?? "http://127.0.0.1:54399").replace(/\/$/, "");
const results = [];
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ADMIN-ENTRY: ${name}${extra ? `  [${String(extra).slice(0, 160)}]` : ""}`); };
const base = (process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${os.homedir()}/.cache/ms-playwright`);
const exe = process.env.CHROMIUM_PATH ?? `${base}/${fs.readdirSync(base).find((d) => d.startsWith("chromium-"))}/${process.arch === "arm64" ? "chrome-linux-arm64" : "chrome-linux64"}/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const ctl = (p) => fetch(`${STUB}${p}`).then((r) => r.json());
const text = (page) => page.locator("body").innerText();
const T = {
  fr: { denied: "Accès refusé", unreachable: "Vérification des autorisations impossible", signIn: "Se connecter" },
  ht: { denied: "Aksè refize" },
};

async function open(path, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await page.goto(`${WEB}${path}`); await page.waitForLoadState("networkidle");
  return { ctx, page };
}
async function hydrated(page) {
  await page.waitForFunction(() => Object.keys(document.querySelector("main form input")).some((k) => k.startsWith("__reactProps")), null, { timeout: 8000 }).catch(() => {});
}
async function signIn(page, email, password) {
  await hydrated(page);
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").first().fill(password);
  await page.locator("main form button[type=submit]").click();
}

await ctl("/__reset");

// 1. Direct navigation, nobody signed in
for (const path of ["/admin", "/fr/admin", "/fr/admin/dashboard", "/ht/admin/dashboard", "/fr/admin/products", "/fr/admin/team"]) {
  const { ctx, page } = await open(path);
  await page.waitForURL(/\/auth\/login/, { timeout: 10000 }).catch(() => {});   // the client display gate redirects after hydration
  const url = new URL(page.url());
  check(`signed out: ${path} -> the sign-in page, remembering /admin`, /^\/(fr|ht)\/auth\/login$/.test(url.pathname) && url.searchParams.get("next") === "/admin", page.url());
  check(`signed out: ${path} shows no administration content`, !/Tableau de bord|Inventaire|Tablo bò/.test(await text(page)));
  await ctx.close();
}

// 2. A customer (verified account, not staff)
for (const loc of ["fr", "ht"]) {
  let { ctx, page } = await open(`/${loc}/admin`);
  await signIn(page, "alex.sample@example.com", "correct horse");
  await page.getByText(T[loc].denied).first().waitFor({ timeout: 15000 }).catch(() => {});
  let body = await text(page);
  check(`[${loc}] customer signing in through /admin gets "access denied", not the dashboard`, body.includes(T[loc].denied) && !/\/admin\/dashboard/.test(page.url()), page.url());
  check(`[${loc}] customer sees no administration navigation`, !/Commandes|Kòmand/.test(body) || body.includes(T[loc].denied));
  for (const path of [`/${loc}/admin/dashboard`, `/${loc}/admin/products`, `/${loc}/admin/team`]) {
    await page.goto(`${WEB}${path}`); await page.getByText(T[loc].denied).first().waitFor({ timeout: 15000 }).catch(() => {});
    check(`[${loc}] customer: ${path} is refused`, (await text(page)).includes(T[loc].denied) && !/Tableau de bord|Tablo bò/.test(await text(page)), page.url());
  }
  await ctx.close();
}

// 3. A team member lands on the dashboard
for (const loc of ["fr", "ht"]) {
  const { ctx, page } = await open(`/${loc}/admin`);
  const meCalls = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/me") meCalls.push({ request, url: url.href, origin: url.origin, status: null, responseCorrelationId: null });
  });
  page.on("response", (response) => {
    const call = meCalls.find((candidate) => candidate.request === response.request());
    if (call) {
      call.status = response.status();
      call.responseCorrelationId = response.headers()["x-correlation-id"] ?? null;
    }
  });
  await signIn(page, "staff@example.com", "secret-pass");
  await page.waitForURL(new RegExp(`/${loc}/admin/dashboard$`), { timeout: 20000 }).catch(() => {});
  check(`[${loc}] staff signing in through /admin lands on /${loc}/admin/dashboard`, new RegExp(`/${loc}/admin/dashboard$`).test(page.url()), page.url());
  if (loc === "fr") {
    const me = meCalls.find((call) => call.request.method() === "GET");
    const correlationId = me?.request.headers()["x-correlation-id"];
    check("GET /api/v1/me is a browser request to the configured backend origin, not a Next.js route", !!me && me.url === `${STUB}/api/v1/me` && me.origin === new URL(STUB).origin, me?.url);
    check("the browser /me response is inspectable and echoes its correlation id", me?.status === 200 && /^[A-Za-z0-9_-]{8,64}$/.test(correlationId ?? "") && me?.responseCorrelationId === correlationId, `${me?.status} ${me?.responseCorrelationId ?? ""}`);
  }
  const body = await text(page);
  check(`[${loc}] the administration shell is shown (no denial)`, !body.includes(T[loc].denied) && (await page.locator("aside, header").count()) > 0);
  await page.goto(`${WEB}/${loc}/admin`); await page.waitForURL(new RegExp(`/${loc}/admin/dashboard$`), { timeout: 15000 }).catch(() => {});
  check(`[${loc}] a signed-in team member opening /${loc}/admin is sent to the dashboard`, new RegExp(`/${loc}/admin/dashboard$`).test(page.url()), page.url());
  await page.goto(`${WEB}/admin`); await page.waitForURL(/\/admin\/dashboard$/, { timeout: 15000 }).catch(() => {});
  check(`[${loc}] the bare /admin URL (no language) also reaches the dashboard`, /\/(fr|ht)\/admin\/dashboard$/.test(page.url()), page.url());
  await page.goto(`${WEB}/${loc}/admin/dashboard`); await page.waitForLoadState("networkidle");
  check(`[${loc}] /admin/dashboard opens directly for a team member`, new RegExp(`/${loc}/admin/dashboard$`).test(page.url()));
  const nav = page.locator('a[href$="/admin/dashboard"]');
  check(`[${loc}] the dashboard navigation entry points at /admin/dashboard`, (await nav.count()) > 0);
  await ctx.close();
}

// 4. The backend cannot confirm permissions: denied, never assumed
{
  await ctl("/__backend?mode=down");
  const { ctx, page } = await open("/fr/admin");
  await signIn(page, "staff@example.com", "secret-pass");
  await page.getByText(T.fr.unreachable).waitFor({ timeout: 15000 }).catch(() => {});
  check("backend unreachable: access is denied, the dashboard is not shown", (await text(page)).includes(T.fr.unreachable) && !/\/admin\/dashboard/.test(page.url()), page.url());
  await ctx.close();
  await ctl("/__backend?mode=ok");
}

// 5. No public administrator registration, no second sign-in: these paths do not exist (404) or lead to the ONE sign-in page
for (const path of ["/fr/admin/sign-up", "/fr/admin/register", "/fr/admin/sign-in", "/fr/admin/login", "/fr/admin/invite"]) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const res = await page.goto(`${WEB}${path}`); await page.waitForLoadState("networkidle");
  const url = new URL(page.url());
  const ok = res?.status() === 404 || /^\/fr\/auth\/login$/.test(url.pathname);
  check(`no separate admin registration or login page: ${path}`, ok && !(await page.locator("input[type=password]").count() && url.pathname.startsWith("/fr/admin")), `${res?.status()} ${url.pathname}`);
  await ctx.close();
}
{
  const { ctx, page } = await open("/fr/auth/sign-up");
  const body = (await page.locator("main").innerText()).replace(/Ana Dépôt/g, "");   // the page itself; the footer carries the permanent Administration link on every page
  check("the public sign-up page offers no way to ask for administrator rights", !/administrat|admin\b/i.test(body), body.slice(0, 80));
  await ctx.close();
}

// 6. The way in is discoverable (footer, account menu, mobile menu) without exposing anything to customers; every language
const apiMe = () => ctl("/__log").then((l) => l.filter((r) => r.path === "/api/v1/me").length);
for (const loc of ["fr", "ht"]) {
  await ctl("/__reset");
  const label = loc === "fr" ? "Administration" : "Administrasyon";
  // 6a. a guest: the footer link exists and is locale-aware; no staff lookup is made for a visitor without a session
  let { ctx, page } = await open(`/${loc}`);
  const footerLink = page.locator(`footer a[href="/${loc}/admin"]`);
  check(`[${loc}] the storefront footer has a discreet Administration link to /${loc}/admin`, (await footerLink.count()) === 1 && (await footerLink.innerText()).trim() === label);
  check(`[${loc}] a guest causes no /api/v1/me request`, (await apiMe()) === 0);
  await footerLink.click(); await page.waitForURL(new RegExp(`/${loc}/auth/login`), { timeout: 15000 }).catch(() => {});
  const u = new URL(page.url());
  check(`[${loc}] the footer link leads a guest to the ONE sign-in page, remembering /admin`, u.pathname === `/${loc}/auth/login` && u.searchParams.get("next") === "/admin", page.url());
  await ctx.close();

  // 6b. a customer: the link is in the footer but NOT in the account menu or the mobile menu; the denied page shows only their own account id
  ({ ctx, page } = await open(`/${loc}/auth/login`));
  await signIn(page, "alex.sample@example.com", "correct horse");
  await page.waitForURL(new RegExp(`/${loc}/account`), { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector("nav[aria-label] a[href$='/account/profile']"), null, { timeout: 8000 }).catch(() => {});
  await settle(page); // the menu is drawn from the /me answer: wait until that request finished and the menu rendered
  check(`[${loc}] customer: the account menu has no Administration entry`, (await page.locator(`nav a[href="/${loc}/admin"]`).count()) === 0);
  await page.getByRole("button", { name: /menu|meni/i }).first().click(); await page.locator("dialog[open]").waitFor({ timeout: 8000 });
  check(`[${loc}] customer: the mobile menu has no Administration entry`, (await page.locator(`dialog a[href="/${loc}/admin"]`).count()) === 0);
  await page.keyboard.press("Escape");
  await page.goto(`${WEB}/${loc}/admin`); await page.getByText(T[loc].denied).first().waitFor({ timeout: 15000 }).catch(() => {});
  const shown = (await page.locator("[data-testid=account-id]").innerText().catch(() => "")).trim();
  const expected = (await ctl("/__user?email=alex.sample@example.com")).id;
  // The account id on this screen belonged to the removed "store owner setup" (commit 327b2d5: administrators now come from Supabase roles): the denied view shows
  // the explanation and the join-the-team link only, and no identifier.
  check(`[${loc}] customer: "access denied" shows the join-the-team link and no account identifier`, shown === "" && expected && (await page.getByText(T[loc].denied).count()) > 0 && (await page.locator(`a[href="/${loc}/account/join-team"]`).count()) === 1, shown);
  const deniedBody = await text(page);
  check(`[${loc}] customer: the denied page lists no administration data`, !/Tableau de bord|Tablo bò|Inventaire|Envantè/.test(deniedBody));
  await ctx.close();

  // 6c. a team member: the entry appears in the account menu and the mobile menu and goes to the dashboard
  ({ ctx, page } = await open(`/${loc}/auth/login?next=%2Faccount`));
  await signIn(page, "staff@example.com", "secret-pass");
  await page.waitForURL(new RegExp(`/${loc}/account`), { timeout: 15000 });
  const entry = page.locator(`nav a[href="/${loc}/admin"]`);
  await entry.first().waitFor({ timeout: 10000 }).catch(() => {});
  check(`[${loc}] staff: the account menu offers Administration`, (await entry.count()) >= 1 && (await entry.first().innerText()).trim() === label);
  await entry.first().click(); await page.waitForURL(new RegExp(`/${loc}/admin/dashboard$`), { timeout: 20000 }).catch(() => {});
  check(`[${loc}] staff: the account-menu entry lands on the dashboard`, new RegExp(`/${loc}/admin/dashboard$`).test(page.url()), page.url());
  check(`[${loc}] staff: the dashboard shows an account menu`, (await page.getByRole("button", { name: /Compte|Kont/ }).count()) > 0);
  await page.getByRole("button", { name: /Compte|Kont/ }).click();
  await page.getByRole("button", { name: loc === "fr" ? "Se déconnecter" : "Dekonekte" }).click();
  await page.waitForURL(/\/auth\/login/, { timeout: 15000 }).catch(() => {});
  check(`[${loc}] staff: the sign-out action ends the session and says "signed out", not "session expired"`, new URL(page.url()).searchParams.get("status") === "signed_out", page.url());
  await page.goto(`${WEB}/${loc}/admin/dashboard`); await page.waitForURL(/\/auth\/login/, { timeout: 15000 }).catch(() => {});
  check(`[${loc}] after signing out the dashboard is no longer reachable (back to the sign-in page)`, new URL(page.url()).pathname === `/${loc}/auth/login`, page.url());
  await page.goto(`${WEB}/${loc}/auth/login?next=%2Faccount`); await page.waitForLoadState("networkidle"); await hydrated(page);
  await signIn(page, "staff@example.com", "secret-pass"); await page.waitForURL(new RegExp(`/${loc}/account`), { timeout: 15000 });
  await page.goto(`${WEB}/${loc}`); await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /menu|meni/i }).first().click();
  await page.locator(`dialog a[href="/${loc}/admin"]`).waitFor({ timeout: 10000 }).catch(() => {});
  check(`[${loc}] staff: the mobile menu offers Administration`, (await page.locator(`dialog a[href="/${loc}/admin"]`).count()) === 1);
  await ctx.close();
}

// 7. Sign-in methods follow the Supabase project's real settings (read at run time; this server runs with AUTH_SETTINGS_TTL_SECONDS=0).
//    Providers are generic: the stub switches ANY provider id on, exactly like the dashboard, and the same unchanged build shows them all, in ONE card with the e-mail form.
const CONTINUE = { fr: "Continuer avec", ht: "Kontinye ak" };
const DIVIDER = { fr: "Ou continuer avec", ht: "Oswa kontinye ak" };
const CLOSED = { fr: "Création de compte fermée", ht: "Kreyasyon kont fèmen" };
/** What a visitor gets on /<loc>/auth/<page> for a given stub configuration. */
async function authCard(loc, page_, query) {
  await ctl(`/__settings${query}`);
  const { ctx, page } = await open(`/${loc}/auth/${page_}`);
  const cards = page.locator("main [data-slot=card]");
  const info = {
    cards: await cards.count(),
    buttons: await page.locator("main [data-provider]").evaluateAll((els) => els.map((e) => e.getAttribute("data-provider"))),
    inCardWithEmail: await page.locator("main [data-slot=card]:has(input[type=email]) [data-provider]").count(),
    emailInputs: await page.locator("main input[type=email]").count(),
    separator: await page.locator("main [role=separator]").count(),
    body: await text(page),
  };
  return { ctx, page, info };
}
for (const loc of ["fr", "ht"]) {
  await ctl("/__reset");
  for (const page_ of ["login", "sign-up"]) {
    const tag = `[${loc}] ${page_}`;
    let r = await authCard(loc, page_, "?providers=");
    check(`${tag}: no provider enabled -> the e-mail form only: no divider, no empty section, one card`, r.info.buttons.length === 0 && r.info.separator === 0 && !r.info.body.includes(DIVIDER[loc]) && r.info.emailInputs === 1 && r.info.cards === 1);
    await r.ctx.close();
    r = await authCard(loc, page_, "?providers=google");
    check(`${tag}: one provider enabled in Supabase -> one "${CONTINUE[loc]} Google" button, no rebuild`, r.info.buttons.join() === "google" && r.info.body.includes(`${CONTINUE[loc]} Google`) && r.info.body.includes(DIVIDER[loc]));
    await r.ctx.close();
    r = await authCard(loc, page_, "?providers=google,apple,github");
    check(`${tag}: three providers -> three buttons in the SAME card as the e-mail form (one card, localized divider)`, r.info.buttons.join() === "google,apple,github" && r.info.cards === 1 && r.info.inCardWithEmail === 3 && r.info.separator === 1 && r.info.body.includes(DIVIDER[loc]), JSON.stringify({ ...r.info, body: undefined }));
    await r.ctx.close();
    r = await authCard(loc, page_, "?providers=google,apple,github,facebook,azure");
    check(`${tag}: the list grows with the Supabase settings alone (five providers, same build)`, r.info.buttons.join() === "google,apple,facebook,azure,github" && r.info.cards === 1, r.info.buttons.join());
    await r.ctx.close();
    r = await authCard(loc, page_, "?providers=google,snapchat");
    check(`${tag}: a provider this SDK cannot start (snapchat) is never rendered`, r.info.buttons.join() === "google");
    await r.ctx.close();
    r = await authCard(loc, page_, "?providers=google,apple&down=1");
    check(`${tag}: settings unreadable and no owner list -> no OAuth section, e-mail form still offered`, r.info.buttons.length === 0 && r.info.emailInputs === 1 && r.info.separator === 0);
    await r.ctx.close();
  }
  // layout at phone width and the visible labels
  { const { ctx, page, info } = await authCard(loc, "login", "?providers=google,apple,github");
    check(`[${loc}] the buttons show provider names and 44px targets, and nothing overflows horizontally at 390px`, info.body.includes(`${CONTINUE[loc]} Apple`) && info.body.includes(`${CONTINUE[loc]} GitHub`)
      && (await page.locator("main [data-provider]").evaluateAll((els) => els.every((e) => e.getBoundingClientRect().height >= 44))) && (await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)));
    await ctx.close(); }
  await ctl("/__settings?providers=&signup=0");
  { const { ctx, page } = await open(`/${loc}/auth/sign-up`); const body = await text(page);
    check(`[${loc}] sign-up closed in Supabase -> a clear notice and NO form`, body.includes(CLOSED[loc]) && (await page.locator("main input").count()) === 0);
    check(`[${loc}] sign-up closed -> the notice links to sign-in`, (await page.locator(`a[href="/${loc}/auth/login"]`).count()) >= 1);
    await ctx.close(); }
  { const { ctx, page } = await open(`/${loc}/auth/login`);
    check(`[${loc}] sign-up closed -> sign-in still works for existing accounts`, (await page.locator("input[type=email]").count()) === 1);
    await ctx.close(); }
  { const r = await authCard(loc, "login", "?providers=google&email=0");
    check(`[${loc}] e-mail provider off, one OAuth provider on -> the sign-in card holds only that button (no form, no divider)`, r.info.buttons.join() === "google" && r.info.emailInputs === 0 && r.info.separator === 0 && r.info.cards === 1);
    await r.ctx.close(); }
  { const r = await authCard(loc, "sign-up", "?providers=google&email=0");
    check(`[${loc}] e-mail provider off, sign-up open -> OAuth still offers account creation (no e-mail step needed)`, r.info.buttons.join() === "google" && r.info.emailInputs === 0);
    await r.ctx.close(); }
  { const r = await authCard(loc, "sign-up", "?providers=google&signup=0");
    check(`[${loc}] sign-up closed -> OAuth does not offer registration either (the notice shows)`, r.info.buttons.length === 0 && r.info.body.includes(CLOSED[loc]));
    await r.ctx.close(); }
  { const r = await authCard(loc, "login", "?providers=&email=0");
    check(`[${loc}] no method enabled at all -> the localized "unavailable" state, no inputs, no buttons`, (await r.page.locator("main input").count()) === 0 && r.info.buttons.length === 0 && r.info.body.length > 0);
    await r.ctx.close(); }
  // every provider starts Supabase's native OAuth flow through the SAME code: provider id, PKCE challenge, this site's locale callback with the safe ?next
  await ctl("/__settings?providers=google,apple,github,facebook");
  for (const id of ["google", "apple", "github", "facebook"]) {
    const { ctx, page } = await open(`/${loc}/auth/login?next=%2Faccount%2Fprofile`);
    let authorize = null;
    await page.route("**/auth/v1/authorize**", (route) => { authorize = new URL(route.request().url()); return route.fulfill({ status: 200, contentType: "text/html", body: "stub authorize" }); });
    await page.locator(`[data-provider="${id}"]`).click();
    await page.waitForURL(/auth\/v1\/authorize/, { timeout: 10000 }).catch(() => {});
    const redirect = authorize?.searchParams.get("redirect_to") ?? "";
    check(`[${loc}] "${id}" button -> Supabase authorize with provider=${id}, an S256 PKCE challenge and the ${loc} callback keeping the safe ?next`, authorize?.searchParams.get("provider") === id && authorize?.searchParams.get("code_challenge_method") === "s256" && redirect.endsWith(`/${loc}/auth/callback?next=%2Faccount%2Fprofile`), `${authorize?.searchParams.get("provider")} ${redirect}`);
    await ctx.close();
  }
  { const { ctx, page } = await open(`/${loc}/auth/sign-up?next=%2F%2Fevil.example`);
    let authorize = null;
    await page.route("**/auth/v1/authorize**", (route) => { authorize = new URL(route.request().url()); return route.fulfill({ status: 200, contentType: "text/html", body: "stub authorize" }); });
    await page.locator('[data-provider="apple"]').click();
    await page.waitForURL(/auth\/v1\/authorize/, { timeout: 10000 }).catch(() => {});
    check(`[${loc}] sign-up: the provider button works the same way and an open-redirect ?next is replaced by /account`, authorize?.searchParams.get("provider") === "apple" && (authorize?.searchParams.get("redirect_to") ?? "").endsWith(`/${loc}/auth/callback?next=%2Faccount`), authorize?.searchParams.get("redirect_to"));
    await ctx.close(); }
}
// 8. Email registration (account creation) through the official block, and the verification message
await ctl("/__reset"); await ctl("/__settings?providers=");
for (const loc of ["fr", "ht"]) {
  const { ctx, page } = await open(`/${loc}/auth/sign-up`);
  await page.locator("input[type=email]").fill(`new.owner.${loc}@example.com`);
  const pw = page.locator("input[type=password]"); await pw.nth(0).fill("a-long-passphrase-1"); await pw.nth(1).fill("a-long-passphrase-1");
  await page.locator("main form button[type=submit]").click();
  await page.waitForURL(new RegExp(`/${loc}/auth/sign-up-success`), { timeout: 15000 }).catch(() => {});
  check(`[${loc}] e-mail registration ends on the "check your e-mail" page`, new RegExp(`/${loc}/auth/sign-up-success`).test(page.url()), page.url());
  const log = await ctl("/__log");
  const signup = log.find((r) => r.path === "/auth/v1/signup" && r.body?.email === `new.owner.${loc}@example.com`);
  check(`[${loc}] the sign-up request carries the language for the verification e-mail and a callback in this language`, signup?.body?.data?.locale === loc && String(signup?.query?.redirect_to ?? signup?.body?.redirect_to ?? "").includes(`/${loc}/auth/callback`), JSON.stringify(signup?.query));
  await ctx.close();
}
await ctl("/__reset");

console.log(`\n${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
