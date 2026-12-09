/**
 * JOURNEY C-01 / D-01 (docs/testing/journeys.md): a guest finds a product, sees each currency's own price, reserves it in USD, and follows the reservation.
 * Runs on Chromium, and on Firefox and WebKit with `--browser firefox|webkit` (GAP-2). Verified three ways: the UI, the API (staff view) and the database rows.
 */
import { guestPhone } from "../framework/factories";
import { query } from "../framework/db";
import { expect, requireStack, test } from "../framework/fixtures";

requireStack();

// Precondition of every reservation journey: the store's pickup is configured (the seed of the stack does it). Without it the server refuses reservations and the
// checkout is blocked, which is correct behaviour but not what these journeys verify: fail at once with the reason instead of timing out on a disabled button.
test.beforeAll(async ({ request }) => {
  const pickup = await (await request.get(`${process.env.API_URL}/api/v1/store/pickup`)).json();
  expect(pickup.status, "the test store's pickup is not configured: seed the stack (e2e/storefront/seed.py)").toBe("available");
});

test("guest: product → cart (USD) → reservation → tracking; the server holds the stock and snapshots the USD price", async ({ page, catalog, staff, pages }) => {
  const product = await catalog.product({ label: "Lanterne", prices: [{ currency: "HTG", retail: "1250.00" }, { currency: "USD", retail: "9.50" }], stock: 10 });

  // Each currency has its own price; nothing is converted. The page shows the price of the currency chosen in the header (HTG by default).
  await pages.product.open(product.slug);
  await expect(pages.product.heading).toHaveText(product.name.fr);
  await expect(page.getByText(/1\s?250,00\sHTG/).first()).toBeVisible();
  await pages.product.chooseCurrency("USD");
  await expect(page.getByText(/9,50\sUSD/).first()).toBeVisible();
  await expect(page.getByText(/1\s?250,00\sHTG/)).toHaveCount(0);            // the USD view never shows a converted or leftover HTG figure
  await pages.product.addToCart();
  await pages.cart.open();
  await expect(page.getByText(product.name.fr).first()).toBeVisible();
  await pages.cart.setQuantity(3);
  await expect(page.getByText(/28,50\sUSD/).first()).toBeVisible();          // 3 x 9.50, in USD only
  await pages.cart.checkout();

  const phone = guestPhone();
  await pages.reserve.fillContact({ firstName: "Marie", lastName: "Essai", phone });
  await pages.reserve.confirmPickup();
  await pages.reserve.acceptTermsAndSubmit();
  const reference = await pages.reserve.reference();
  await expect(page.getByText("En attente de validation").first()).toBeVisible();

  // API (staff view): the server's decision.
  const list = await staff.get(`/admin/reservations?q=${reference}`);
  const row = list.json.items.find((i: { reference: string }) => i.reference === reference);
  const detail = (await staff.get(`/admin/reservations/${row.id}`)).json;
  expect(detail.status).toBe("PENDING_REVIEW");
  expect(detail.lines.map((l: { quantity: number; currency: string }) => [l.quantity, l.currency])).toEqual([[3, "USD"]]);

  // Database: the snapshot and the held stock, read independently of the API.
  const lines = query("select l.quantity, l.currency, l.unit_price, l.pricing_kind, l.product_name from reservation_lines l join reservations r on r.id = l.reservation_id where r.reference = :'ref'", { ref: reference });
  expect(lines).toEqual([{ quantity: "3", currency: "USD", unit_price: "9.50", pricing_kind: "RETAIL", product_name: expect.stringContaining(product.name.fr.split(" ")[0]) }]);
  const stock = query("select on_hand, reserved from inventory_items where product_id = :'id' and variant_id is null", { id: product.id });
  expect(stock).toEqual([{ on_hand: "10", reserved: "3" }]);
  expect(query("select status, contact_phone from reservations where reference = :'ref'", { ref: reference })[0].status).toBe("PENDING_REVIEW");

  // Tracking from ANOTHER browser context must prove reference + phone to the server.
  const other = await page.context().browser()!.newContext();
  const tab = await other.newPage();
  const { TrackingPage } = await import("../framework/pages/storefront");
  await new TrackingPage(tab).open(reference, phone);
  await expect(tab.getByText("En attente de validation").first()).toBeVisible();
  await other.close();
});

test("a price change after reserving never alters the reservation's snapshot", async ({ catalog, staff, pages }) => {
  const product = await catalog.product({ label: "Seau", prices: [{ currency: "HTG", retail: "800.00" }], stock: 5 });
  await pages.product.open(product.slug);
  await pages.product.addToCart();
  await pages.cart.open();
  await pages.cart.checkout();
  await pages.reserve.fillContact({ firstName: "Jean", lastName: "Essai", phone: guestPhone() });
  await pages.reserve.confirmPickup();
  await pages.reserve.acceptTermsAndSubmit();
  const reference = await pages.reserve.reference();

  const current = (await staff.get(`/admin/products/${product.id}`)).json;
  const { version, sku, slug, categoryId, name, description, brand, unit, unitNote, status } = current;
  const upd = await staff.send("PUT", `/admin/products/${product.id}`, { version, sku, slug, categoryId, name, description, brand, unit, unitNote, status,
    prices: [{ currency: "HTG", retail: "950.00", sale: null, minOrderQuantity: 1, wholesaleEnabled: false, tiers: [], active: true }], variants: [], attributes: [] });
  expect(upd.status, JSON.stringify(upd.json)).toBe(200);
  expect(query("select unit_price from reservation_lines l join reservations r on r.id = l.reservation_id where r.reference = :'ref'", { ref: reference })).toEqual([{ unit_price: "800.00" }]);
  expect(query("select retail_price from product_prices where product_id = :'id' and currency = 'HTG'", { id: product.id })).toEqual([{ retail_price: "950.00" }]);
});
