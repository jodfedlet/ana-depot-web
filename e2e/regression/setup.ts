/**
 * Before the browser specs: sign the administrator in through the real form (kept as the admin storage state) and make sure one product, category, reservation and
 * customer exist, so that every record page has a real address to open.
 */
import fs from "node:fs";
import path from "node:path";
import { api, staffSession } from "../framework/api";
import { catalogFactory, guestPhone } from "../framework/factories";
import { type Records, admin, adminState, dict, expect, fixtureFile, localStack, signInThroughTheForm, test } from "./support";

test("administrator signs in and test records exist", async ({ page, context }) => {
  fs.mkdirSync(path.dirname(adminState), { recursive: true });
  test.skip(!admin.email || !admin.password, "NOT VERIFIED: no administrator account was given (STAFF_EMAIL / STAFF_PASSWORD)");
  await page.goto("/auth/login?next=%2Fadmin&lang=en");
  await signInThroughTheForm(page, admin.email, admin.password);
  await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.dashboard.title })).toBeVisible();
  await context.storageState({ path: adminState });

  const found: Records = {};
  if (localStack) {
    const staff = await staffSession();
    const factory = catalogFactory(staff);
    const product = await factory.product({ label: "Regression lantern", stock: 50 });
    const reservation = await api("/reservations", {
      method: "POST", idempotent: true,
      body: { lines: [{ productId: product.id, variantId: null, quantity: 1, currency: "HTG" }], contact: { firstName: "Regression", lastName: "Guest", dialCode: "+509", phone: guestPhone(), email: "regression.guest@ana-depot.test" }, locale: "en", acknowledgedTerms: true },
    });
    expect([200, 201], `an English reservation is accepted: ${JSON.stringify(reservation.json)}`).toContain(reservation.status);
    const category = await factory.category();
    const customers = await staff.get("/admin/customers?size=1");
    Object.assign(found, { productId: product.id, productSlug: product.slug, categoryId: category.id, categorySlug: category.slug, reservation: reservation.json.reference, customerId: customers.json?.items?.[0]?.id ?? customers.json?.content?.[0]?.id });
    expect(found.customerId, "the reservation created a customer record").toBeTruthy();
  }
  fs.writeFileSync(fixtureFile, JSON.stringify(found, null, 2));
});
