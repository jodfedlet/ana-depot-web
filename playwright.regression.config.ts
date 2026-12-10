import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * The regression gate of the admin-access incident (docs/incidents/2026-12-09-admin-access.md). Run it with ONE command, `npm run test:regression`
 * (testing/regression.mjs), which builds, serves and seeds what it needs and then calls this configuration.
 */
const out = process.env.REGRESSION_OUT ?? "artifacts/regression/manual";
const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } };

export default defineConfig({
  testDir: "e2e/regression",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  // One worker: the specs share one store and one set of identities, and a release gate must be reproducible.
  workers: 1,
  retries: 0,
  forbidOnly: true,
  outputDir: path.join(out, "results"),
  reporter: [["list"], ["json", { outputFile: path.join(out, "report.json") }], ["junit", { outputFile: path.join(out, "junit.xml") }], ["html", { open: "never", outputFolder: path.join(out, "html") }]],
  use: { baseURL: process.env.BASE_URL, locale: "en-US", trace: "retain-on-failure", screenshot: "only-on-failure", serviceWorkers: "block" },
  projects: [
    { name: "setup", testMatch: /setup\.ts$/, use: desktop },
    { name: "hosts", testMatch: /hosts\.spec\.ts$/ },
    { name: "chromium", testMatch: /(routing|language|legacy|auth|authorization)\.spec\.ts$/, dependencies: ["setup"], use: desktop },
    { name: "chromium-phone", testMatch: /phone\.spec\.ts$/, dependencies: ["setup"], use: { ...devices["Pixel 7"] } },
  ],
});
