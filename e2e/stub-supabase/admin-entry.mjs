/**
 * Browser suite for the administration entry point (/admin) against the STUB stack (NOT real Supabase, NOT the real API): see ./run.mjs for how to build and start it.
 * It checks what the web app decides on its own: redirects, the server-side gate and where an administrator lands. What the BACKEND refuses
 * (every /api/v1/admin/** endpoint x role x anonymous) is proven by the API's AdminAccessMatrixIntegrationTest, not here.
 *
 *   WEB_URL=http://127.0.0.1:3100 npm run e2e:admin-entry
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";

import { assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
assertLocalWeb();
const WEB = process.env.WEB_URL;
const STUB = process.env.STUB_URL ?? "http://127.0.0.1:54399";
const results = [];
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ADMIN-ENTRY: ${name}${extra ? `  [${String(extra).slice(0, 160)}]` : ""}`); };
const base = `${os.homedir()}/.cache/ms-playwright`;
const exe = process.env.CHROMIUM_PATH ?? `${base}/${fs.readdirSync(base).find((d) => d.startsWith("chromium-"))}/chrome-linux64/chrome`;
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
  check(`[${loc}] customer sees no administration navigation`, !/Réservations|Rezèvasyon/.test(body) || body.includes(T[loc].denied));
  for (const path of [`/${loc}/admin/dashboard`, `/${loc}/admin/products`, `/${loc}/admin/team`]) {
    await page.goto(`${WEB}${path}`); await page.getByText(T[loc].denied).first().waitFor({ timeout: 15000 }).catch(() => {});
    check(`[${loc}] customer: ${path} is refused`, (await text(page)).includes(T[loc].denied) && !/Tableau de bord|Tablo bò/.test(await text(page)), page.url());
  }
  await ctx.close();
}

// 3. A team member lands on the dashboard
for (const loc of ["fr", "ht"]) {
  const { ctx, page } = await open(`/${loc}/admin`);
  await signIn(page, "staff@example.com", "secret-pass");
  await page.waitForURL(new RegExp(`/${loc}/admin/dashboard$`), { timeout: 20000 }).catch(() => {});
  check(`[${loc}] staff signing in through /admin lands on /${loc}/admin/dashboard`, new RegExp(`/${loc}/admin/dashboard$`).test(page.url()), page.url());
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
  const body = (await text(page)).replace(/Ana Dépôt/g, "");
  check("the public sign-up page offers no way to ask for administrator rights", !/administrat|admin\b/i.test(body), body.slice(0, 80));
  await ctx.close();
}

console.log(`\n${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
