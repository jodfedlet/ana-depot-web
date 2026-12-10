import { createRequire } from "node:module";
import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { stubBackend } from "./support";

/**
 * axe-core (WCAG 2.0/2.1/2.2 A + AA rules, colour contrast included) on every screen reachable WITHOUT a staff identity, in French and Haitian Creole, on the
 * desktop and mobile projects. Automated rules find roughly a third of real problems: a green run is a floor (keyboard and screen-reader review stay manual).
 * The signed-in account and administration screens are scanned by the full-stack suite (npm run e2e:a11y), which needs the test identities.
 */
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PAGES = ["", "/products", "/cart", "/reserve", "/reservations", "/search?q=x", "/info/terms", "/info/how-it-works", "/auth/login", "/auth/sign-up", "/auth/forgot-password", "/auth/error", "/does-not-exist"];

test.beforeEach(async ({ page }) => stubBackend(page));

for (const locale of ["fr", "ht"]) {
  test(`axe: public and sign-in screens have no WCAG A/AA violation (${locale})`, async ({ page }) => {
    const found: string[] = [];
    for (const p of PAGES) {
      await page.goto(`${p || "/"}${p.includes("?") ? "&" : "?"}lang=${locale}`);
      await page.waitForLoadState("networkidle");
      await page.evaluate(AXE); // CSP (2026-12-08): script-src is 'self', so an injected inline <script> is blocked; DevTools evaluation is not page script, and the CSP stays enforced during the audit
      const violations = await page.evaluate(async (tags) => {
        const r = await (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run(document, { runOnly: { type: "tag", values: tags }, resultTypes: ["violations"] });
        return r.violations.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target.join(" ")}`);
      }, TAGS);
      for (const v of violations) found.push(`${locale} ${p || "/"}: ${v}`);
    }
    expect(found).toEqual([]);
  });
}
