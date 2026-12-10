/** Every address works when opened directly, refreshed, opened in a new tab, reached from another page and through history; unknown addresses are real 404s. */
import {
  adminCreatePages, adminPages, adminState, dict, expect, expectCleanPage, needsAdmin, needsLocalStack, pathAndQuery, productionHost, publicPages, recordPages, records, settled, test,
} from "./support";

test.describe("storefront addresses", () => {
  for (const path of publicPages) {
    test(`${path}: direct, refresh, new tab, trailing slash`, async ({ page, context }) => {
      const response = await page.goto(path);
      if (productionHost) expect(response?.status(), "direct load").toBe(200);
      await settled(page);
      expect(pathAndQuery(page.url())).toBe(path);
      await expectCleanPage(page);
      expect((await page.reload())?.status()).toBe(200);
      await settled(page);
      const tab = await context.newPage();
      expect((await tab.goto(path))?.status()).toBe(200);
      await settled(tab);
      await tab.goto(path === "/" ? "/?x=1" : `${path}/`);
      await settled(tab);
      await expect(tab.getByRole("heading", { name: dict.en.errorPage.notFoundTitle })).toHaveCount(0);
    });
  }

  test("aliases lead to their one canonical page, keeping the query", async ({ page }) => {
    await page.goto("/checkout?x=1");
    await expect.poll(() => pathAndQuery(page.url())).toBe("/reserve?x=1");
  });

  test("product and category addresses of real records", async ({ page }) => {
    needsLocalStack();
    const r = records();
    for (const path of [`/products/${r.productSlug}`, `/categories/${r.categorySlug}`]) {
      expect((await page.goto(path))?.status(), path).toBe(200);
      await settled(page);
      await page.reload();
      await settled(page);
      await expectCleanPage(page);
    }
  });

  test("unknown addresses are real 404s that show the not-found page", async ({ page, evidence }) => {
    evidence.allow(/^http 404 GET .*\/(no-such-page|admin\/no-such-module|products\/a\/b)/);
    for (const path of ["/no-such-page", "/admin/no-such-module", "/products/a/b"]) {
      const response = await page.goto(path);
      if (productionHost) expect(response?.status(), path).toBe(404);
      await expect(page.getByRole("heading", { name: dict.en.errorPage.notFoundTitle }), path).toBeVisible();
      expect(pathAndQuery(page.url())).toBe(path);
    }
  });

  test("the language never appears in an address while browsing", async ({ page }) => {
    await page.goto("/?lang=ht");
    await expect.poll(() => pathAndQuery(page.url())).toBe("/");
    // the links a visitor really has: the catalog, a category of it, a product, the cart
    const steps = [
      ['a[href="/products"]', /^\/products$/],
      ['a[href^="/products?category="]', /^\/products\?category=[^&]+$/],
      ['a[href^="/products/"]', /^\/products\/[^/?]+$/],
      ['a[href="/cart"]', /^\/cart$/],
    ] as const;
    for (const [link, address] of steps) {
      await page.locator(link).filter({ visible: true }).first().click();
      await expect.poll(() => pathAndQuery(page.url())).toMatch(address);
      await settled(page);
      await expectCleanPage(page);
    }
  });
});

test.describe("administration addresses (signed-in administrator)", () => {
  needsAdmin();
  // the state file is written by setup.ts (project dependency)
  test.use({ storageState: adminState });

  test("/admin opens the dashboard", async ({ page }) => {
    const response = await page.goto("/admin?lang=en");
    if (productionHost) expect(response?.status()).toBe(200);
    await expect.poll(() => pathAndQuery(page.url())).toBe("/admin/dashboard");
    await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.dashboard.title })).toBeVisible();
  });

  for (const { path, heading } of adminPages) {
    test(`${path}: direct, refresh, new tab, trailing slash`, async ({ page, context }) => {
      const response = await page.goto(`${path}?lang=en`);
      if (productionHost) expect(response?.status(), "direct load").toBe(200);
      const title = (p = page) => p.getByRole("heading", { level: 1, name: heading("en"), exact: true });
      await expect(title()).toBeVisible();
      await settled(page);
      expect(pathAndQuery(page.url())).toBe(path);
      await expectCleanPage(page);
      expect((await page.reload())?.status()).toBe(200);
      await expect(title()).toBeVisible();
      const tab = await context.newPage();
      expect((await tab.goto(path))?.status()).toBe(200);
      await expect(title(tab)).toBeVisible();
      await tab.goto(`${path}/`);
      await expect(title(tab)).toBeVisible();
    });
  }

  for (const path of adminCreatePages) {
    test(`${path}: direct and refresh`, async ({ page }) => {
      expect((await page.goto(path))?.status()).toBe(200);
      await settled(page);
      await page.reload();
      await settled(page);
      await expect(page.locator("main form, main input").first()).toBeVisible();
      await expectCleanPage(page);
    });
  }

  test("record pages (product, category, reservation, customer): direct, refresh, new tab", async ({ page, context }) => {
    needsLocalStack();
    const paths = recordPages(records());
    expect(paths.length).toBe(4);
    for (const path of paths) {
      expect((await page.goto(path))?.status(), path).toBe(200);
      await settled(page);
      expect(pathAndQuery(page.url())).toBe(path);
      await expectCleanPage(page);
      await page.reload();
      await settled(page);
      const tab = await context.newPage();
      expect((await tab.goto(path))?.status(), path).toBe(200);
      await settled(tab);
      await tab.close();
    }
  });

  test("moving through the menu, then back and forward", async ({ page }) => {
    await page.goto("/admin/dashboard?lang=en");
    await settled(page);
    const visited = ["/admin/products", "/admin/inventory", "/admin/reservations", "/admin/customers", "/admin/settings"];
    for (const path of visited) {
      await page.locator(`aside a[href="${path}"]`).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe(path);
      await settled(page);
    }
    for (const path of [...visited].reverse().slice(1)) {
      await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname).toBe(path);
      await settled(page);
    }
    await page.goForward();
    await expect.poll(() => new URL(page.url()).pathname).toBe(visited[1]);
    await settled(page);
  });

  test("/admin/orders is the reservations list, and an old payment-methods address opens the settings", async ({ page }) => {
    await page.goto("/admin/orders?lang=en");
    await expect.poll(() => pathAndQuery(page.url())).toBe("/admin/reservations");
    await settled(page);
    await page.goto("/admin/payment-methods");
    await expect.poll(() => new URL(page.url()).pathname).toBe("/admin/settings");
    await settled(page);
  });

  test.describe("with the service worker in control", () => {
    test.use({ serviceWorkers: "allow" });
    test("admin deep links and refresh behave the same", async ({ page }) => {
      test.skip(!productionHost, "the dev server registers no service worker");
      await page.goto("/?lang=en");
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      await page.reload();
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { message: "the worker controls the page" }).toBe(true);
      await page.goto("/admin/products");
      await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.products.title })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.products.title })).toBeVisible();
    });
  });
});
