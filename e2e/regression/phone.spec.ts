/** A phone-sized screen: the language list and the admin menu work, on the same addresses. */
import { adminState, dict, expect, expectCleanPage, needsAdmin, pathAndQuery, settled, test } from "./support";

test("storefront: choosing a language keeps the address", async ({ page }) => {
  await page.goto("/products?q=lantern&lang=en");
  await settled(page);
  // on a phone the language list is in the menu
  await page.getByRole("button", { name: dict.en.nav.openMenu }).click();
  await page.getByRole("dialog").locator("select").selectOption("ht");
  await expect(page.locator("html")).toHaveAttribute("lang", "ht");
  expect(pathAndQuery(page.url())).toBe("/products?q=lantern");
  await expectCleanPage(page);
});

test.describe("administration", () => {
  needsAdmin();
  test.use({ storageState: adminState });
  test("opens directly, moves through the menu and refreshes", async ({ page }) => {
    await page.goto("/admin?lang=en");
    await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.dashboard.title })).toBeVisible();
    await page.getByRole("button", { name: dict.en.admin.nav.openMenu }).click();
    await page.getByRole("dialog").locator('a[href="/admin/inventory"]').click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/admin/inventory");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.inventory.title })).toBeVisible();
    await expectCleanPage(page);
  });
});
