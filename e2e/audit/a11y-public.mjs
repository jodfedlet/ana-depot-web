/** Accessibility scan (axe-core, WCAG 2.0/2.1/2.2 A + AA, colour contrast included) of every PUBLIC and authentication page, fr and ht, 390 px and 1280 px. No account needed. A green run is a floor, not a certificate. */
import fs from "node:fs";
import { createRequire } from "node:module";
import { check, env, launch, newPage, results, settle } from "../storefront/lib.mjs";

const require = createRequire(import.meta.url);
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PAGES = ["", "/products", "/search?q=zzz", "/cart", "/reserve", "/reservations", "/auth/login", "/auth/sign-up", "/auth/forgot-password", "/auth/update-password", "/info/how-it-works", "/info/pickup", "/info/contact", "/info/terms", "/info/privacy", "/info/returns", "/info/reservation-policy", "/info/cookies", "/products/inexistant"];
const browser = await launch();
for (const locale of ["fr", "ht"]) {
  for (const width of [1280, 390]) {
    const { ctx, page } = await newPage(browser, { width });
    for (const path of PAGES) {
      await page.goto(`${env.WEB}${path || "/"}${path.includes("?") ? "&" : "?"}lang=${locale}`, { waitUntil: "domcontentloaded" });
      await settle(page, 500);
      await page.evaluate(AXE); // CSP (2026-12-08): script-src is 'self', so an injected inline <script> is blocked; DevTools evaluation is not page script, and the CSP stays enforced during the audit
      const res = await page.evaluate((tags) => axe.run(document, { runOnly: { type: "tag", values: tags }, resultTypes: ["violations"] }), TAGS);
      const v = res.violations.map((x) => `${x.id} (${x.impact}) x${x.nodes.length}: ${x.nodes[0].target.join(" ")}`);
      check(`axe ${locale}${path || "/"} @${width}px: no WCAG A/AA violation`, v.length === 0, v.slice(0, 3).join(" | "));
    }
    await ctx.close();
  }
}
console.log(`\n${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
await browser.close();
process.exit(results.some((r) => !r.ok) ? 1 : 0);
