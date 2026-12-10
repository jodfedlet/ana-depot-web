/** The language is state, not an address: switching changes the words only; the choice persists; a signed-in person's choice follows the account. */
import { api, newCustomer, signInPassword } from "../framework/api";
import {
  type Lang, adminPages, adminState, chooseLanguage, dict, expect, expectCleanPage, languages, needsAdmin, needsLocalStack, pathAndQuery, settled, signInThroughTheForm, test,
} from "./support";

for (const [browserLanguage, expected] of [["fr-FR", "fr"], ["ht-HT", "ht"], ["en-GB", "en"], ["de-DE", "en"]] as const) {
  test.describe(`first visit with a ${browserLanguage} browser`, () => {
    test.use({ locale: browserLanguage });
    test(`is shown in ${expected}`, async ({ page }) => {
      await page.goto("/products");
      await expect(page.locator("html")).toHaveAttribute("lang", expected);
      await settled(page);
      expect(pathAndQuery(page.url())).toBe("/products");
      await expectCleanPage(page);
    });
  });
}

test("switching keeps the address, the query and what was typed, without reloading; the choice survives refresh and reopening the browser", async ({ page, browser, evidence }) => {
  await page.goto("/search?q=lantern");
  await settled(page);
  await page.evaluate(() => { (window as unknown as { __sameDocument: boolean }).__sameDocument = true; });
  const box = page.locator('input[type="search"], input[role="combobox"]').first();
  await box.fill("typed but not sent");
  for (const lang of ["ht", "fr", "en"] as Lang[]) {
    await chooseLanguage(page, lang);
    expect(pathAndQuery(page.url())).toBe("/search?q=lantern");
    await expect(box).toHaveValue("typed but not sent");
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument), "no reload").toBe(true);
    await expectCleanPage(page);
  }
  await chooseLanguage(page, "ht");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ht");
  const state = await page.context().storageState();
  const reopened = await browser.newContext({ storageState: state, locale: "en-US" });
  await evidence.watch(reopened);
  const again = await reopened.newPage();
  await again.goto("/cart");
  await expect(again.locator("html")).toHaveAttribute("lang", "ht");
  await reopened.close();
});

test.describe("administration in the three languages", () => {
  needsAdmin();
  test.use({ storageState: adminState });

  test("every module is translated in place, on the same address", async ({ page }) => {
    test.setTimeout(300_000);
    for (const { path, heading } of adminPages) {
      await page.goto(`${path}?lang=en`);
      await expect(page.getByRole("heading", { level: 1, name: heading("en"), exact: true }), path).toBeVisible();
      await settled(page);
      for (const lang of languages) {
        await chooseLanguage(page, lang);
        await expect(page.getByRole("heading", { level: 1, name: heading(lang), exact: true }), `${path} in ${lang}`).toBeVisible();
        expect(pathAndQuery(page.url())).toBe(path);
        await expectCleanPage(page);
      }
    }
  });

  test("a filtered list keeps its filter while the language changes", async ({ page }) => {
    await page.goto("/admin/reservations?status=pending_review&lang=en");
    await settled(page);
    await chooseLanguage(page, "fr");
    expect(pathAndQuery(page.url())).toBe("/admin/reservations?status=pending_review");
    await expect(page.getByRole("heading", { level: 1, name: dict.fr.admin.list.title })).toBeVisible();
  });
});

test("signed in: the chosen language is saved to the account and applied on another device", async ({ page, browser, evidence }) => {
  needsLocalStack();
  const customer = await newCustomer();
  await page.goto("/auth/login?next=%2Faccount%2Fprofile");
  await signInThroughTheForm(page, customer.email, customer.password);
  await expect.poll(() => pathAndQuery(page.url())).toBe("/account/profile");
  await settled(page);
  await chooseLanguage(page, "ht");
  const token = await signInPassword(customer.email, customer.password);
  await expect.poll(async () => (await api("/me", { token })).json.preferences?.locale, { message: "stored by the API" }).toBe("ht");

  const other = await browser.newContext({ locale: "en-US" });
  await evidence.watch(other);
  const device = await other.newPage();
  await device.goto("/auth/login?next=%2Faccount%2Fprofile");
  await expect(device.locator("html")).toHaveAttribute("lang", "en");
  await signInThroughTheForm(device, customer.email, customer.password);
  await expect(device.locator("html")).toHaveAttribute("lang", "ht");
  expect(pathAndQuery(device.url())).toBe("/account/profile");
  await other.close();
});
