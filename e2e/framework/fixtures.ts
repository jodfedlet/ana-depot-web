import { test as base, expect } from "@playwright/test";
import { type StaffSession, staffSession } from "./api";
import { notReady } from "./env";
import { type CatalogFactory, catalogFactory } from "./factories";
import { CartPage, ProductPage, ReservePage, TrackingPage } from "./pages/storefront";

/**
 * FIXTURES of the journey suites:
 *   staff      a staff session (API) for setup and verification, one per worker
 *   catalog    a data factory bound to that session; what a test creates is retired after it (factories.ts)
 *   evidence   (automatic) collects console errors, page errors, failed requests and 5xx answers; attached to the report when a test fails, and a test FAILS on an
 *              uncaught page error or a 5xx from the API (a journey that "looks right" while the server errors is not a pass)
 *   pages      page objects (product, cart, reserve, tracking)
 * Screenshots, video and the Playwright trace on failure are configured in playwright.config.ts (project "journeys-*").
 */
type Pages = { product: ProductPage; cart: CartPage; reserve: ReservePage; tracking: TrackingPage };
type Evidence = { consoleErrors: string[]; pageErrors: string[]; failedRequests: string[]; serverErrors: string[] };

export const test = base.extend<{ catalog: CatalogFactory; pages: Pages; evidence: Evidence }, { staff: StaffSession }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take their dependencies by destructuring; this one has none
  staff: [async ({}, use) => { await use(await staffSession()); }, { scope: "worker" }],
  catalog: async ({ staff }, use) => { const f = catalogFactory(staff); await use(f); await f.cleanup(); },
  pages: async ({ page }, use) => { await use({ product: new ProductPage(page), cart: new CartPage(page), reserve: new ReservePage(page), tracking: new TrackingPage(page) }); },
  evidence: [async ({ page }, use, testInfo) => {
    const e: Evidence = { consoleErrors: [], pageErrors: [], failedRequests: [], serverErrors: [] };
    page.on("console", (m) => { if (m.type() === "error") e.consoleErrors.push(m.text().slice(0, 300)); });
    page.on("pageerror", (err) => e.pageErrors.push(String(err).slice(0, 300)));
    page.on("requestfailed", (r) => { const f = r.failure()?.errorText ?? ""; if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(f)) e.failedRequests.push(`${r.method()} ${r.url().split("?")[0]} ${f}`); });
    page.on("response", (r) => { if (r.status() >= 500) e.serverErrors.push(`${r.status()} ${r.request().method()} ${r.url().split("?")[0]}`); });
    await use(e);
    if (testInfo.status !== testInfo.expectedStatus || e.pageErrors.length || e.serverErrors.length) {
      await testInfo.attach("browser-evidence.json", { body: JSON.stringify(e, null, 2), contentType: "application/json" });
    }
    expect(e.pageErrors, "uncaught errors in the page").toEqual([]);
    expect(e.serverErrors, "server errors (5xx) during the journey").toEqual([]);
  }, { auto: true }],
});
export { expect };

/** Call at the top of a journey file: skipped (reported as not verified, never passed) when the local stack is not configured. */
export const requireStack = () => { const why = notReady(); test.skip(!!why, why ?? ""); };
