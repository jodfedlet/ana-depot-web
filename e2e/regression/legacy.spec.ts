/** The former /fr, /ht and /en addresses: one redirect to the canonical page, path and query kept, the language they named remembered. */
import type { Page } from "@playwright/test";
import { adminState, expect, expectCleanPage, needsAdmin, pathAndQuery, settled, test } from "./support";

async function follows(page: Page, from: string, to: string, lang: string) {
  const navigations: string[] = [];
  const record = (f: { url(): string }) => { if (f === page.mainFrame()) navigations.push(f.url()); };
  page.on("framenavigated", record);
  await page.goto(from);
  await expect.poll(() => pathAndQuery(page.url()), { message: from }).toBe(to);
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
  await settled(page);
  page.off("framenavigated", record);
  expect(pathAndQuery(page.url()), "stays there (no loop)").toBe(to);
  expect(navigations.length, `no redirect loop from ${from}`).toBeLessThanOrEqual(4);
  expect(await page.evaluate(() => window.localStorage.getItem("ana.locale"))).toBe(lang);
  await expectCleanPage(page);
}

// the first document of each test is the prefixed address itself
test.beforeEach(({ evidence }) => { evidence.allow(/^prefixed-navigation /); });

for (const [from, to, lang] of [
  ["/fr", "/", "fr"],
  ["/ht/products", "/products", "ht"],
  ["/fr/products?currency=USD&q=lantern", "/products?currency=USD&q=lantern", "fr"],
  ["/en/cart", "/cart", "en"],
  ["/ht/info/terms", "/info/terms", "ht"],
  ["/fr/auth/login?next=%2Fadmin", "/auth/login?next=%2Fadmin", "fr"],
  ["/ht/login", "/auth/login", "ht"],
] as const) {
  test(`${from} → ${to} (${lang})`, async ({ page }) => { await follows(page, from, to, lang); });
}

test("a signed-out visitor of an old admin address is sent to sign in, then back to the canonical page", async ({ page }) => {
  await page.goto("/ht/admin/products?page=2");
  await expect.poll(() => pathAndQuery(page.url())).toBe("/auth/login?next=%2Fadmin%2Fproducts%3Fpage%3D2");
  await expect(page.locator("html")).toHaveAttribute("lang", "ht");
});

test.describe("old administration addresses (signed in)", () => {
  needsAdmin();
  test.use({ storageState: adminState });
  for (const [from, to, lang] of [
    ["/ht/admin", "/admin/dashboard", "ht"],
    ["/fr/admin", "/admin/dashboard", "fr"],
    ["/en/admin/dashboard", "/admin/dashboard", "en"],
    ["/fr/admin/reservations?status=pending_review", "/admin/reservations?status=pending_review", "fr"],
    ["/ht/admin/orders", "/admin/reservations", "ht"],
  ] as const) {
    test(`${from} → ${to} (${lang})`, async ({ page }) => { await follows(page, from, to, lang); });
  }
});
