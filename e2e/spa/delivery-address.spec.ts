import { createRequire } from "node:module";
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { haitiDivisionsFixture } from "../../src/lib/geo/haiti.fixture";
import { API_ORIGIN } from "./support";

/**
 * The checkout's delivery address on the real bundle, on a phone (Pixel 7) and a desktop, with a STUBBED backend (this proves the UI, not the API: the API's own
 * tests check the dataset and every relationship server-side). Delivery is the only way offered, so the address step opens directly. The Haitian hierarchy is a
 * fixture generated from the API's dataset. Covers the mandatory regression (Gonaïves is never offered in Ouest), the address abroad, layout on a narrow screen
 * (no sideways scrolling, lists inside the screen, 44 px targets) and axe (WCAG A/AA) on the step.
 */
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const cartLine = {
  key: "p1@HTG", productId: "p1", slug: "article-test", name: "Article de test", image: { src: "/placeholder.svg", alt: "" }, unit: "UNIT",
  pricing: { currency: "HTG", base: 100000, retail: 100000, tiers: [], minQty: 1 }, unitPrice: { amount: 100000, currency: "HTG" }, priceKind: "retail", quantity: 1, availability: "IN_STOCK",
};

async function stub(page: Page) {
  await page.route(`${API_ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const origin = (await route.request().headerValue("origin")) ?? "*";
    const reply = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": origin, "access-control-expose-headers": "x-correlation-id" }, body: JSON.stringify(body) });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": origin, "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST" } });
    if (url.pathname === "/api/v1/store/pickup") return reply({ status: "disabled", unavailableMessage: null, location: null, instructions: null });
    if (url.pathname === "/api/v1/store/delivery") return reply({ enabled: true, zones: [] });
    if (url.pathname === "/api/v1/store/geo/haiti") return reply(haitiDivisionsFixture);
    if (url.pathname === "/api/v1/store/checkout-quote") {
      return reply({ currency: "HTG", lines: [], subtotal: "1000.00", delivery: { status: "OUTSIDE_AREA", zoneName: null, fee: null, minimumOrder: null, minDays: null, maxDays: null }, total: null, paymentMethods: [], pickupAvailable: false });
    }
    return reply({ type: "about:blank", title: "Service Unavailable", status: 503, code: "e2e_stub_unavailable" }, 503);
  });
  await page.route("**/auth/v1/settings*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ external: { email: true }, disable_signup: false }) }));
  await page.addInitScript((line) => window.localStorage.setItem("ana.cart.v4", JSON.stringify([line])), cartLine);
}

async function toAddressStep(page: Page) {
  await page.goto("/reserve?lang=fr");
  await page.locator('input[name="given-name"]').fill("Marie");
  await page.locator('input[name="family-name"]').fill("Joseph");
  await page.locator('input[name="tel-national"]').fill("37000000");
  await page.getByRole("button", { name: "Continuer vers la réception" }).click();
  await expect(page.getByTestId("delivery-form")).toBeVisible();
}

const box = (page: Page, name: string) => page.getByRole("combobox", { name, exact: true });
async function pick(page: Page, name: string, text: string) {
  await box(page, name).fill(text);
  await page.getByRole("listbox", { name }).getByRole("option", { name: text, exact: true }).click();
}
async function offered(page: Page, name: string): Promise<string[]> {
  await box(page, name).click();
  const names = await page.getByRole("listbox", { name }).getByRole("option").evaluateAll((els) => els.map((e) => (e.querySelector("span.min-w-0")?.textContent ?? "").trim()));
  await page.keyboard.press("Escape");
  return names;
}
async function noSidewaysScroll(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll, "the page never scrolls sideways").toBeLessThanOrEqual(width);
}

test.beforeEach(async ({ page }) => stub(page));

test("REGRESSION: Haïti → Ouest has no Gonaïves; Artibonite has it, then only its own sections", async ({ page }) => {
  await toAddressStep(page);
  await expect(box(page, "Département")).toHaveCount(0); // nothing Haitian before the country
  await pick(page, "Pays", "Haïti");
  await pick(page, "Département", "Ouest");
  const ouest = await offered(page, "Commune");
  expect(ouest).not.toContain("Gonaïves");
  expect(ouest).toEqual(expect.arrayContaining(["Port-au-Prince", "Carrefour", "Delmas", "Pétion-Ville", "Tabarre"]));
  await pick(page, "Département", "Artibonite");
  await expect(box(page, "Commune")).toHaveValue("");
  const artibonite = await offered(page, "Commune");
  expect(artibonite).toContain("Gonaïves");
  await box(page, "Commune").fill("gonaives");
  await page.getByRole("option", { name: "Gonaïves", exact: true }).click();
  const gonaives = haitiDivisionsFixture.departments.find((d) => d.id === "HT05")!.communes.find((c) => c.name === "Gonaïves")!;
  expect(await offered(page, "Section communale")).toEqual(gonaives.sections.map((s) => s.name));
  await noSidewaysScroll(page);
});

test("an address abroad is typed, without Haitian lists", async ({ page }) => {
  await toAddressStep(page);
  await pick(page, "Pays", "Canada");
  await expect(box(page, "Département")).toHaveCount(0);
  await page.getByLabel(/^Ville/).fill("Montréal");
  await page.getByLabel(/Code postal/).fill("H2T 1S1");
  await page.getByLabel(/Adresse \/ Rue/).fill("5500 avenue du Parc");
  // valid address, no zone covers it: the store's answer is shown, nothing is invented
  await expect(page.getByTestId("delivery-unavailable")).toBeVisible();
  await noSidewaysScroll(page);
});

test("fits a phone screen and passes axe (WCAG A/AA)", async ({ page }) => {
  await toAddressStep(page);
  await pick(page, "Pays", "Haïti");
  await pick(page, "Département", "Artibonite");
  await pick(page, "Commune", "Gonaïves");
  await noSidewaysScroll(page);
  const width = page.viewportSize()!.width;
  for (const name of ["Pays", "Département", "Commune", "Section communale"]) {
    const b = (await box(page, name).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `${name} stays inside the screen`).toBeLessThanOrEqual(width);
    expect(b.height, `${name} is at least 44 px high`).toBeGreaterThanOrEqual(44);
  }
  await box(page, "Commune").click();
  const list = (await page.getByRole("listbox", { name: "Commune" }).boundingBox())!;
  expect(list.x + list.width, "the open list stays inside the screen").toBeLessThanOrEqual(width);
  const option = (await page.getByRole("listbox", { name: "Commune" }).getByRole("option").first().boundingBox())!;
  expect(option.height, "options are at least 44 px high").toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Escape");

  await page.evaluate(AXE);
  const violations = await page.evaluate(async () => {
    const r = await (window as unknown as { axe: { run: (c: Element, o: object) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } })
      .axe.run(document.querySelector("[data-testid=delivery-form]")!, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target.join(" ")}`);
  });
  expect(violations).toEqual([]);
});
