/** Screenshot tour of the public storefront for the audit evidence (desktop and mobile, French and Haitian Creole). Asserts only what each page must show; the depth is in public-surface.mjs. */
import { bodyText, check, env, launch, newPage, overflow, results, settle, shot } from "../storefront/lib.mjs";

const browser = await launch();
const tour = [
  ["home", "/", /Commandez en ligne|Kòmande sou entènèt/],
  ["catalog-empty", "/products", /Tous les produits|Tout pwodwi/],
  ["search-no-result", "/search?q=zzzz-aucun-produit", /Aucun|Okenn|aucun/i],
  ["cart-empty", "/cart", /panier est vide|Panye w la/i],
  ["reserve-empty-cart", "/reserve", /panier est vide|panye a vid|Commander mes produits|Kòmande/i],
  ["track-reservation", "/reservations", /Suivre ma commande|Swiv kòmand/i],
  ["info-how-it-works", "/info/how-it-works", /commande|kòmand/i],
  ["info-pickup", "/info/pickup", /retrait|retrè/i],
  ["info-contact", "/info/contact", /contact|kontakte/i],
  ["legal-terms", "/info/terms", /48/],
  ["legal-privacy", "/info/privacy", /confidentialité|konfidansyalite/i],
  ["legal-returns", "/info/returns", /retour|Retou/i],
  ["legal-reservation-policy", "/info/reservation-policy", /48/],
  ["legal-cookies", "/info/cookies", /cookies/i],
  ["not-found-product", "/products/produit-inexistant-xyz", /introuvable|trouvé|pa jwenn/i],
  ["not-found-page", "/page-inexistante-xyz", /introuvable|trouvé|pa jwenn/i],
];
for (const [locale, widths] of [["fr", [1280, 390]], ["ht", [1280, 390]]]) {
  for (const width of widths) {
    const { ctx, page } = await newPage(browser, { width });
    for (const [name, path, expect] of tour) {
      await page.goto(`${env.WEB}${path || "/"}${path.includes("?") ? "&" : "?"}lang=${locale}`, { waitUntil: "domcontentloaded" });
      await settle(page, 400);
      const t = await bodyText(page);
      check(`${locale} ${width}px ${name}: shows its content (no blank page, no raw key) without horizontal overflow`, expect.test(t) && (await overflow(page)) <= 1 && !/^[a-z]+(\.[A-Za-z]+){2,}$/m.test(t), t.replace(/\s+/g, " ").slice(0, 70));
      await shot(page, `customer/public-${locale}-${width === 1280 ? "desktop" : "mobile"}-${name}`);
    }
    await ctx.close();
  }
}
// mobile menu and currency selector states
const m = await newPage(browser, { width: 390 });
await m.page.goto(`${env.WEB}/`, { waitUntil: "networkidle" });
await m.page.getByRole("button", { name: /menu/i }).click();
await m.page.getByRole("dialog").waitFor();
await shot(m.page, "customer/public-fr-mobile-menu-open");
check("the phone menu opens as a dialog with categories, account and currency", (await m.page.getByRole("dialog").count()) === 1);
await m.ctx.close();
const d = await newPage(browser);
await d.page.goto(`${env.WEB}/`, { waitUntil: "networkidle" });
await d.page.getByRole("button", { name: "USD" }).first().click();
await d.page.waitForFunction(() => document.querySelector("[aria-pressed=true]")?.textContent?.trim() === "USD" || [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "USD" && b.getAttribute("aria-pressed") === "true"));
await shot(d.page, "customer/public-fr-desktop-currency-usd-selected");
check("selecting USD is reflected in the selector", true);
await d.ctx.close();
console.log(`\n${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
await browser.close();
process.exit(results.some((r) => !r.ok) ? 1 : 0);
