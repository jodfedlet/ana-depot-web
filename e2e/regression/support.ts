/**
 * Shared by the regression specs: the target under test, the test identities, and the evidence every browser test collects. A test FAILS on any uncaught error,
 * console error, Content-Security-Policy violation, failed request or 4xx/5xx answer it did not explicitly expect, and on any address of this site that carries a
 * language (visited or linked).
 */
import fs from "node:fs";
import path from "node:path";
import { type BrowserContext, type Page, expect, test as base } from "@playwright/test";
import { en } from "../../src/i18n/messages/en";
import { fr } from "../../src/i18n/messages/fr";
import { ht } from "../../src/i18n/messages/ht";

export const dict = { en, fr, ht } as const;
export type Lang = keyof typeof dict;
export const languages: readonly Lang[] = ["fr", "ht", "en"];

export const target = (process.env.REGRESSION_TARGET ?? "local-prod") as "local-prod" | "local-dev" | "url";
/** The dev server answers 200 to everything and sends no production headers: status and header checks are meaningless there. */
export const productionHost = target !== "local-dev";
export const baseUrl = (process.env.BASE_URL ?? "").replace(/\/+$/, "");
export const apiUrl = (process.env.API_URL ?? "").replace(/\/+$/, "");
/** The disposable local stack: identities and data may be created. A remote target is only read, and signs in only with accounts given to the run. */
export const localStack = target !== "url";

export const admin = { email: process.env.STAFF_EMAIL ?? "", password: process.env.STAFF_PASSWORD ?? "" };
export const remoteCustomer = { email: process.env.E2E_CUSTOMER_EMAIL ?? "", password: process.env.E2E_CUSTOMER_PASSWORD ?? "" };

const stateDir = path.resolve(process.env.REGRESSION_OUT ?? "artifacts/regression/manual", "state");
export const adminState = path.join(stateDir, "admin.json");
export const fixtureFile = path.join(stateDir, "records.json");
export type Records = { productId?: string; productSlug?: string; categoryId?: string; categorySlug?: string; reservation?: string; customerId?: string };
export const records = (): Records => (fs.existsSync(fixtureFile) ? JSON.parse(fs.readFileSync(fixtureFile, "utf8")) : {});

export const needsAdmin = () => base.skip(!admin.email || !admin.password, "NOT VERIFIED: no administrator account was given (STAFF_EMAIL / STAFF_PASSWORD)");
export const needsLocalStack = () => base.skip(!localStack, "NOT VERIFIED on a remote target: this test creates or changes data and runs only on the local stack");

/** An address of this site that starts with a language. */
export const prefixed = (url: string): boolean => {
  const u = new URL(url, baseUrl || "http://site.invalid");
  return (!baseUrl || u.origin === new URL(baseUrl).origin) && /^\/(fr|ht|en)(\/|$)/.test(u.pathname);
};

export class Evidence {
  readonly problems: string[] = [];
  private readonly allowed: RegExp[] = [];
  /** Something this test provokes on purpose (a wrong password, an unknown page). */
  allow(...patterns: RegExp[]) { this.allowed.push(...patterns); }
  add(problem: string) { this.problems.push(problem.slice(0, 400)); }
  unexpected() { return this.problems.filter((p) => !this.allowed.some((re) => re.test(p))); }

  async watch(context: BrowserContext) {
    await context.exposeBinding("__cspViolation", (_s, v: string) => this.add(`csp ${v}`));
    await context.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => (window as unknown as { __cspViolation: (v: string) => void }).__cspViolation(`${e.violatedDirective} ${e.blockedURI}`));
    });
    context.on("weberror", (e) => this.add(`pageerror ${String(e.error())}`));
    // "Failed to load resource" repeats what the response and requestfailed listeners record with the address
    context.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) this.add(`console ${m.text()}`); });
    context.on("requestfailed", (r) => { const why = r.failure()?.errorText ?? ""; if (!/ERR_ABORTED/.test(why)) this.add(`requestfailed ${r.method()} ${r.url().split("?")[0]} ${why}`); });
    context.on("response", (r) => { if (r.status() >= 400) this.add(`http ${r.status()} ${r.request().method()} ${r.url().split("?")[0]}`); });
    const watchPage = (page: Page) => page.on("framenavigated", (f) => { if (f === page.mainFrame() && prefixed(f.url())) this.add(`prefixed-navigation ${new URL(f.url()).pathname}`); });
    context.pages().forEach(watchPage);
    context.on("page", watchPage);
  }
}

export const test = base.extend<{ evidence: Evidence }>({
  evidence: [async ({ context }, use, testInfo) => {
    const evidence = new Evidence();
    await evidence.watch(context);
    await use(evidence);
    if (evidence.problems.length) await testInfo.attach("browser-evidence.txt", { body: evidence.problems.join("\n"), contentType: "text/plain" });
    expect(evidence.unexpected(), "unexpected browser errors, failed requests or locale-prefixed addresses").toEqual([]);
  }, { auto: true }],
});
export { expect };

/** Nothing on screen is a raw translation key or an unfilled placeholder, and no link of this site carries a language. */
export async function expectCleanPage(page: Page) {
  const text = await page.locator("body").innerText();
  expect(text.trim().length, "blank screen").toBeGreaterThan(40);
  expect(text, "unfilled placeholder").not.toMatch(/\{[a-z][A-Za-z]*\}/);
  expect(text, "raw translation key").not.toMatch(/(^|\s)(admin|adminRole|adminTeam|adminNotif|common|nav|apiErrors|fieldErrors|account|auth|store)\.[a-z][A-Za-z]+(\.[A-Za-z_]+)*(\s|$)/);
  const links = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLAnchorElement | HTMLLinkElement | HTMLFormElement>("a[href], link[rel=canonical], link[rel=alternate], form[action]"),
    (e) => (e instanceof HTMLFormElement ? e.action : e.href)));
  expect(links.filter(prefixed), "links with a language in their path").toEqual([]);
}

/** The page finished: its heading is there, no loading placeholder remains and the data requests ended. */
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main h1, h1").first()).toBeVisible();
  for (const l of languages) await expect(page.getByRole("status", { name: dict[l].admin.guard.loading })).toHaveCount(0);
}

export const pathAndQuery = (url: string) => { const u = new URL(url); return `${u.pathname}${u.search}`; };

export async function signInThroughTheForm(page: Page, email: string, password: string) {
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
}

export async function chooseLanguage(page: Page, lang: Lang) {
  await page.locator(`[role="group"] button[lang="${lang}"]`).first().click();
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
}

/** The administration pages with a fixed address, and the heading each one shows. */
export const adminPages: { path: string; heading: (l: Lang) => string }[] = [
  { path: "/admin/dashboard", heading: (l) => dict[l].admin.dashboard.title },
  { path: "/admin/products", heading: (l) => dict[l].admin.products.title },
  { path: "/admin/categories", heading: (l) => dict[l].admin.categories.title },
  { path: "/admin/inventory", heading: (l) => dict[l].admin.inventory.title },
  { path: "/admin/reservations", heading: (l) => dict[l].admin.list.title },
  { path: "/admin/customers", heading: (l) => dict[l].admin.customers.title },
  { path: "/admin/payments", heading: (l) => dict[l].admin.payments.title },
  { path: "/admin/manual-payments", heading: (l) => dict[l].admin.manualPay.queueTitle },
  { path: "/admin/notifications", heading: (l) => dict[l].adminNotif.title },
  { path: "/admin/reports", heading: (l) => dict[l].admin.reports.title },
  { path: "/admin/settings", heading: (l) => dict[l].admin.settings.title },
  { path: "/admin/pickup-settings", heading: (l) => dict[l].admin.pickupSettings.title },
  { path: "/admin/team", heading: (l) => dict[l].adminTeam.title },
  { path: "/admin/security", heading: (l) => dict[l].adminSecurity.title },
];
export const adminCreatePages = ["/admin/products/new", "/admin/categories/new"];

/** Pages of one record (their address carries an id the setup found or created). */
export const recordPages = (r: Records): string[] => [
  r.productId && `/admin/products/${r.productId}`,
  r.categoryId && `/admin/categories/${r.categoryId}`,
  r.reservation && `/admin/reservations/${r.reservation}`,
  r.customerId && `/admin/customers/${r.customerId}`,
].filter((p): p is string => !!p);

export const publicPages = ["/", "/products", "/categories", "/cart", "/search", "/reserve", "/reservations", "/info/terms", "/info/pickup", "/auth/login", "/auth/sign-up", "/auth/forgot-password"];
