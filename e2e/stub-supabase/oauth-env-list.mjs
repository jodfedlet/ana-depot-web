/**
 * The OWNER'S build-time provider list (NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS) against the STUB stack (NOT real Supabase). Build the app with the list, e.g.
 *   NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS="github, nope ,Google" NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_stubstubstubstub1234 NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:54399 npm run build
 * start the stub and `AUTH_SETTINGS_TTL_SECONDS=0 next start -p 3100 -H 127.0.0.1`, then
 *   ENV_LIST="github, nope ,Google" WEB_URL=http://127.0.0.1:3100 npm run e2e:oauth-list
 * It proves: the list is the allow-list AND the order, unsupported ids (nope) are ignored, a listed provider that Supabase has not enabled is not offered (no dead-end button),
 * a provider enabled in Supabase but absent from the list is not offered, and with Supabase's settings unreadable the list is shown as written.
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";
import { assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
assertLocalWeb();
const WEB = process.env.WEB_URL;
const STUB = process.env.STUB_URL ?? "http://127.0.0.1:54399";
const LIST = process.env.ENV_LIST;
if (!LIST) { console.error('Set ENV_LIST to the value the app was built with, e.g. ENV_LIST="github, nope ,Google"'); process.exit(2); }
const KNOWN = ["google", "apple", "github", "facebook", "azure"];
const expected = LIST.split(",").map((p) => p.trim().toLowerCase()).filter((p) => KNOWN.includes(p));
const results = [];
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  OAUTH-LIST: ${name}${extra ? `  [${extra}]` : ""}`); };
const base = `${os.homedir()}/.cache/ms-playwright`;
const exe = process.env.CHROMIUM_PATH ?? `${base}/${fs.readdirSync(base).find((d) => d.startsWith("chromium-"))}/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const ctl = (p) => fetch(`${STUB}${p}`).then((r) => r.json());
async function buttons(loc, page_, query) {
  await ctl(`/__settings${query}`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/${loc}/auth/${page_}`); await page.waitForLoadState("networkidle");
  const ids = await page.locator("main [data-provider]").evaluateAll((els) => els.map((e) => e.getAttribute("data-provider")));
  await ctx.close();
  return ids;
}
await ctl("/__reset");
for (const page_ of ["login", "sign-up"]) {
  check(`${page_}: all enabled in Supabase -> exactly the owner's list, in the owner's order, unsupported ids ignored`, (await buttons("fr", page_, "?providers=google,apple,github,facebook")).join() === expected.join(), expected.join());
  check(`${page_}: a listed provider that Supabase has not enabled is not offered`, (await buttons("fr", page_, `?providers=${expected[0]}`)).join() === expected[0]);
  check(`${page_}: a provider enabled in Supabase but not in the owner's list is not offered`, !(await buttons("fr", page_, "?providers=google,apple,github,facebook,azure")).includes("azure"));
  check(`${page_}: Supabase settings unreadable -> the owner's list as written`, (await buttons("fr", page_, "?providers=&down=1")).join() === expected.join());
}
await ctl("/__reset");
console.log(`\n${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
