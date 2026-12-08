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
export default defineConfig({
  testDir: "e2e/spa",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  outputDir: "test-results",
  use: {
    baseURL: process.env.SPA_BASE_URL ?? "http://127.0.0.1:4173",
    locale: "fr-FR",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } }, testIgnore: /(real-dev-api|full-stack)/ },
    { name: "chromium-mobile", use: { ...devices["Pixel 7"] }, testMatch: /(routing|a11y)\.spec/ },
    { name: "real-dev-api", use: { ...devices["Desktop Chrome"] }, testMatch: /real-dev-api/ },
    { name: "full-stack", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 }, baseURL: process.env.WEB_URL }, testMatch: /full-stack/, timeout: 120_000 },
  ],
});
