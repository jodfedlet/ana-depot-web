/**
 * Browser check of the "authentication unavailable" state. Build and start the app with a MISSING or INVALID Supabase configuration, e.g.
 *   (no VITE_SUPABASE_* at all)   or   VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=not-a-key
 * (VITE_* are inlined at build time, so each configuration needs its own build), then `npm run e2e:unavailable`.
 * A key that looks like a SECRET does not even build (vite/plugins.ts refuses it).
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";

import { assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
assertLocalWeb();   // the web URL must be named explicitly and be local: there is no default port
const WEB = process.env.WEB_URL;
const base = (process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${os.homedir()}/.cache/ms-playwright`);
const exe = process.env.CHROMIUM_PATH ?? `${base}/${fs.readdirSync(base).find((d) => d.startsWith("chromium-"))}/${process.arch === "arm64" ? "chrome-linux-arm64" : "chrome-linux64"}/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const results = [];
const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  CONFIG-UNAVAILABLE: ${n}${x ? `  [${x}]` : ""}`); };
const title = { fr: "Connexion indisponible", ht: "Koneksyon pa disponib" };
const requests = [];
for (const loc of ["fr", "ht"]) {
  const ctx = await browser.newContext({ locale: loc === "ht" ? "ht-HT" : "fr-FR", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on("request", (r) => { if (/\/auth\/v1\//.test(r.url())) requests.push(r.url()); });
  for (const p of ["login", "sign-up", "sign-up-success", "forgot-password", "update-password"]) {
    await page.goto(`${WEB}/auth/${p}`); await page.waitForLoadState("networkidle");
    const main = page.locator("main");
    check(`[${loc}] /auth/${p}: localized unavailable state, no inputs, no form`, (await main.getByText(title[loc]).count()) === 1 && (await main.locator("input, form, textarea").count()) === 0);
  }
  await page.goto(`${WEB}/admin`); await page.waitForLoadState("networkidle");
  // Without a configuration nobody can be signed in: the gate sends the visitor to the ONE sign-in page (as before the migration: /admin -> /admin/dashboard -> sign-in),
  // which shows the localized "unavailable" state. What matters: no staff content and no input anywhere on the way.
  await page.waitForURL(new RegExp(`/auth/login`), { timeout: 10000 }).catch(() => {});
  check(`[${loc}] /admin: no staff access and no sign-in inputs when auth is not configured`, new URL(page.url()).pathname === `/auth/login` && (await page.locator("main").getByText(title[loc]).count()) === 1 && (await page.locator("main").locator("input, form, textarea").count()) === 0 && !/Tableau de bord|Tablo bò/.test(await page.locator("body").innerText()), page.url());
  await ctx.close();
}
check("no request to any Supabase Auth endpoint was made", requests.length === 0, requests.join(","));
console.log(`\n${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
