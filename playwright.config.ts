import { defineConfig, devices } from "@playwright/test";

/**
 * Browser suites of the static Vite SPA (Chromium). They run against a BUILT site served by the production static host (wrangler dev on ./dist):
 *   npm run build && npm run serve:static        (then, in another shell)   npm run test:e2e:spa
 * Variables:
 *   SPA_BASE_URL      the served site (default http://127.0.0.1:4173)
 *   E2E_API_ORIGIN    the VITE_API_BASE_URL the build was made with (default: the value of VITE_API_BASE_URL)
 *   E2E_REAL_DEV=1    also run e2e/spa/real-dev-api.spec.ts: NO stubs, the real development API, the site presented as https://dev.anadepot.com (see that file)
 *   E2E_FULL_STACK=1  project `full-stack` (e2e/spa/full-stack.spec.ts): customer, staff, authorization and storage journeys on the local full stack of e2e/stack/up.sh
 * The other suites (e2e/storefront, e2e/admin, e2e/real-supabase, ...) are standalone scripts with their own runners: see e2e/README.md.
 */
const desktop = { viewport: { width: 1280, height: 900 } };
const spaIgnore = /(real-dev-api|full-stack)/;

export default defineConfig({
  testDir: "e2e/spa",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  // One worker by default. The journeys are written to be parallel-safe (each test creates its own data): the runner raises this with PW_WORKERS.
  workers: Number(process.env.PW_WORKERS ?? 1),
  // Retries are for DIAGNOSIS only (PW_RETRIES=1 to see whether a failure is intermittent): a release run uses 0, and a test that passes only on retry is reported as flaky.
  retries: Number(process.env.PW_RETRIES ?? 0),
  reporter: [["list"], ["html", { open: "never", outputFolder: process.env.PLAYWRIGHT_HTML_REPORT ?? "playwright-report" }]],
  outputDir: process.env.PW_OUTPUT_DIR ?? "test-results",
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}-{platform}{ext}",
  use: {
    baseURL: process.env.SPA_BASE_URL ?? "http://127.0.0.1:4173",
    locale: "fr-FR",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], ...desktop }, testIgnore: spaIgnore },
    { name: "chromium-mobile", use: { ...devices["Pixel 7"] }, testMatch: /(routing|a11y|delivery-address)\.spec/ },
    // Optional engines (GAP-2): `node testing/run.mjs e2e --browser firefox` (or webkit); install with `npx playwright install firefox webkit`.
    { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], ...desktop }, testIgnore: spaIgnore },
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"], ...desktop }, testIgnore: spaIgnore },
    { name: "real-dev-api", use: { ...devices["Desktop Chrome"] }, testMatch: /real-dev-api/ },
    { name: "full-stack", use: { ...devices["Desktop Chrome"], ...desktop, baseURL: process.env.WEB_URL }, testMatch: /full-stack/, timeout: 120_000 },
    // Journeys on the local full stack (e2e/journeys, framework in e2e/framework): parallel-safe, verified through the UI, the API and the database.
    { name: "journeys", testDir: "e2e/journeys", fullyParallel: true, use: { ...devices["Desktop Chrome"], ...desktop, baseURL: process.env.WEB_URL, serviceWorkers: "block" }, timeout: 120_000 },
    { name: "journeys-firefox", testDir: "e2e/journeys", fullyParallel: true, use: { ...devices["Desktop Firefox"], ...desktop, baseURL: process.env.WEB_URL, serviceWorkers: "block" }, timeout: 120_000 },
    { name: "journeys-webkit", testDir: "e2e/journeys", fullyParallel: true, use: { ...devices["Desktop Safari"], ...desktop, baseURL: process.env.WEB_URL, serviceWorkers: "block" }, timeout: 120_000 },
    // Visual baselines: Chromium only, frozen clock, stubbed data, no service worker (e2e/visual/visual.spec.ts).
    { name: "visual", testDir: "e2e/visual", use: { ...devices["Desktop Chrome"], ...desktop, timezoneId: "America/Port-au-Prince", reducedMotion: "reduce", serviceWorkers: "block" } },
  ],
});
