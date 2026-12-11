import { expect, test, type Page } from "@playwright/test";
import { API_ORIGIN, stubBackend } from "./support";

// STUBBED API (wiring of the real bundle, not the server): the server side of F2/F3 is PickupSettingsApiIntegrationTest in ../ana-depot-api, and the real-stack
// browser check is e2e/storefront (customer journey, pickup disabled).

const location = {
  storeName: "Magasin témoin", addressLine: "12, rue Témoin", city: "Port-au-Prince", region: "Ouest", country: "HT", postalCode: null,
  phone: "+509 4444 5555", email: "interne@example.test", additionalLocationInfo: { fr: "", ht: "" },
  schedule: [{ day: 1, open: true, from: "09:00", to: "17:00" }], closureInfo: { fr: "", ht: "" },
};
const instructions = { general: { fr: "Consigne interne témoin", ht: "Enstriksyon temwen" } };

const pickup = (page: Page, body: unknown) =>
  page.route(`${API_ORIGIN}/api/v1/store/pickup`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) }));

test.beforeEach(async ({ page }) => stubBackend(page));

test("F3: disabled pickup shows only the owner's message, never the address, phone or instructions (even if an older API still sends them)", async ({ page }) => {
  await pickup(page, { status: "disabled", unavailableMessage: { fr: "Retrait suspendu pour inventaire", ht: "Retrè sispann" }, location, instructions, openingHoursAreDefault: false });
  // The home page and footer no longer broadcast a pickup pause (owner decision 2026-12-11); the owner's message stays on the pickup page.
  await page.goto("/info/pickup");
  await expect(page.getByText("Retrait suspendu pour inventaire").first()).toBeVisible();
  const body = await page.locator("body").innerText();
  for (const secret of ["12, rue Témoin", "+509 4444 5555", "interne@example.test", "Consigne interne témoin"]) expect(body).not.toContain(secret);
  await expect(page.locator('a[href^="tel:"], a[href^="mailto:interne"]')).toHaveCount(0);
});

test("F2: an available pickup without published contact shows the address but no phone or e-mail", async ({ page }) => {
  await pickup(page, { status: "available", unavailableMessage: null, location: { ...location, phone: null, email: null }, instructions, openingHoursAreDefault: false });
  await page.goto("/");
  await expect(page.getByText("12, rue Témoin").first()).toBeVisible();
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  expect(await page.locator("body").innerText()).not.toContain("+509 4444 5555");
});
