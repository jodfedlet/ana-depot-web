import { type Page, expect } from "@playwright/test";
import { env } from "../env";

/** PAGE OBJECTS of the storefront (French UI). They hold selectors and user steps only; assertions about business outcomes stay in the tests. */
export class ProductPage {
  constructor(private readonly page: Page) {}
  async open(slug: string, locale = "fr") { await this.page.goto(`${env.web}/products/${slug}?lang=${locale}`); await expect(this.heading).toBeVisible(); }
  get heading() { return this.page.getByRole("heading", { level: 1 }); }
  /** The price shown for one currency (the page lists each currency's own price; nothing is converted). */
  priceIn(currency: "HTG" | "USD") { return this.page.getByText(new RegExp(`\\d[\\d\\s ,.]*\\s${currency}\\b`)).first(); }
  async chooseCurrency(currency: "HTG" | "USD") {
    const choice = this.page.getByRole("radio", { name: new RegExp(currency) }).or(this.page.getByRole("button", { name: new RegExp(`^${currency}$`) }));
    if (await choice.count()) await choice.first().click();
  }
  async addToCart() { await this.page.getByRole("button", { name: "Ajouter au panier" }).first().click(); }
}

export class CartPage {
  constructor(private readonly page: Page) {}
  async open() { await this.page.goto(`${env.web}/cart`); }
  line(name: string) { return this.page.getByRole("listitem").filter({ hasText: name }).or(this.page.getByRole("row").filter({ hasText: name })).first(); }
  async setQuantity(quantity: number) { const q = this.page.getByRole("textbox", { name: /Quantité de/ }).first(); await q.fill(String(quantity)); await q.press("Tab"); }
  async checkout() { await this.page.getByRole("link", { name: "Passer à la caisse" }).or(this.page.getByRole("button", { name: "Passer à la caisse" })).first().click(); }
}

export class ReservePage {
  constructor(private readonly page: Page) {}
  async fillContact(c: { firstName: string; lastName: string; phone: string }) {
    await this.page.getByLabel("Prénom").fill(c.firstName);
    await this.page.getByLabel("Nom", { exact: true }).fill(c.lastName);
    await this.page.getByLabel("Téléphone").fill(c.phone);
    await this.page.getByRole("button", { name: "Continuer vers la réception" }).click();
  }
  /** Keeps the pickup that is preselected, then pays cash at the counter. */
  async confirmPickup() {
    await this.page.getByRole("button", { name: "Continuer vers le paiement" }).click();
    await this.page.locator('label:has(input[name="payment-method"])').filter({ hasText: "Espèces au retrait" }).click();
    await this.page.getByRole("button", { name: "Vérifier ma commande" }).click();
  }
  async acceptTermsAndSubmit() {
    const terms = this.page.getByLabel(/lu et j.accepte/);
    if (await terms.count()) await terms.check();
    await this.page.getByRole("button", { name: "Passer la commande" }).click();
  }
  /** The reference the SERVER assigned, read from the confirmation URL. */
  async reference(): Promise<string> {
    await this.page.waitForURL(/\/reserve\/confirmation\/ANA-[A-Z0-9]+/, { timeout: 30_000 });
    return this.page.url().match(/ANA-[A-Z0-9]+/)![0];
  }
}

export class TrackingPage {
  constructor(private readonly page: Page) {}
  async open(reference: string, phone: string) {
    await this.page.goto(`${env.web}/reservations/${reference}`);
    const phoneField = this.page.getByLabel("Téléphone");
    const heading = this.page.getByRole("heading", { level: 1 }).filter({ hasText: reference });
    await expect(phoneField.or(heading)).toBeVisible({ timeout: 15_000 });
    if (await phoneField.isVisible()) { await phoneField.fill(phone); await this.page.getByRole("button", { name: "Afficher", exact: true }).click(); }
    await expect(heading).toBeVisible({ timeout: 15_000 });
  }
  status(text: string) { return this.page.getByText(text).first(); }
}
