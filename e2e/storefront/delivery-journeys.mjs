/**
 * Online store journeys in a real browser, customer AND staff screens: home delivery and store pickup, card (LOCAL FAKE gateway), cash on delivery, cash at pickup,
 * an address outside every zone, a disabled payment method, a failed card payment, a zone created by staff showing its fee at checkout, tracking that follows what
 * staff do, ordering with online payment switched off, and the shop with every payment method switched off.
 *
 * Needs the disposable stack (e2e/stack/up.sh) seeded with seed.py, plus `ana-depot-api/dev/fake-stripe.mjs` wired to the API (api.override.env) and a web build with
 * VITE_CHECKOUT_TEST_ORIGIN. FAKE_STRIPE_URL names the fake (default http://127.0.0.1:9199). It proves nothing about real Stripe.
 */
import { admin, bodyText, check, env, key, launch, newPage, overflow, pageErrors, results, section, settle, shot, until, uniqPhone } from "./lib.mjs";

const FAKE = process.env.FAKE_STRIPE_URL ?? "http://127.0.0.1:9199";
const run = Date.now().toString(36).slice(-5);
const browser = await launch();
const go = async (page, path) => { await page.goto(`${env.WEB}${path}`, { waitUntil: "load" }); await settle(page); };
const snap = async (page, name) => {
  await settle(page);
  check(`${name}: no horizontal overflow`, (await overflow(page)) <= 1, await overflow(page));
  await shot(page, name);
};
const scenario = async (title, body) => {
  section(title);
  try { await body(); } catch (e) { check(`${title}: ran to the end`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" ")); }
};

// ------------------------------------------------------------------ staff, in the administration screens
const { page: staff } = await newPage(browser, { width: 1366 });
await go(staff, "/auth/login?next=/admin/delivery");
await staff.locator('input[type="email"]').fill(env.STAFF_EMAIL);
await staff.locator('input[type="password"]').fill(env.STAFF_PASSWORD);
await staff.locator('form button[type="submit"]').click();
await staff.waitForURL(/\/admin\/delivery/);
await settle(staff);

const click = async (page, name) => { await page.getByRole("button", { name, exact: true }).first().click(); await settle(page); };
/** Presses an order action, then confirms in its dialog. */
const act = async (button) => {
  await staff.getByRole("button", { name: button, exact: true }).first().click();
  const dialog = staff.getByRole("dialog");
  await dialog.waitFor();
  const box = dialog.getByRole("checkbox");
  if (await box.count()) await box.first().check();
  await dialog.getByRole("button").last().click();
  await dialog.waitFor({ state: "detached", timeout: 15000 });
  await settle(staff);
};
const order = async (reference) => {
  const found = (await admin("GET", `/admin/reservations?q=${reference}`)).body.items[0];
  return (await admin("GET", `/admin/reservations/${found.id}`)).body;
};
const openOrder = async (reference) => { await go(staff, `/admin/reservations/${reference}`); await staff.getByRole("heading", { level: 1 }).waitFor(); };

// ------------------------------------------------------------------ customer
const contact = async (page, last, phone) => {
  await page.locator('input[name="given-name"]').fill("Marie");
  await page.locator('input[name="family-name"]').fill(last);
  await page.locator('input[name="tel-national"]').fill(phone);
  await page.locator('input[name="email"]').fill(`e2e+${last.toLowerCase()}@ana-depot.test`);
  await click(page, "Continuer vers la réception");
};
const choose = async (page, group, text) => { await page.locator(`label:has(input[name="${group}"])`).filter({ hasText: text }).first().click(); await settle(page); };
/** A searchable list (country, département, commune): type, then choose the exact entry; Haitian places come from the API's dataset. */
const pick = async (page, label, text) => {
  await page.getByRole("combobox", { name: label }).first().fill(text);
  await page.getByRole("option", { name: text, exact: true }).first().click();
};
const address = async (page, department, commune) => {
  await pick(page, "Pays", "Haïti");
  await pick(page, "Département", department);
  await pick(page, "Commune", commune);
  await page.getByLabel("Localité / Quartier").fill("Centre-ville");
  await page.getByLabel("Adresse / Rue").fill("12, rue des Essais");
  await until(async () => (await page.getByTestId("delivery-available").count()) + (await page.getByTestId("delivery-unavailable").count()) > 0, { timeout: 15000 });
};
const methodsShown = async (page) => { await page.locator('input[name="payment-method"]').first().waitFor(); return (await page.locator('label:has(input[name="payment-method"])').allInnerTexts()).join(" | "); };
const accept = async (page) => { const box = page.getByRole("checkbox", { name: /accepte/ }); if (await box.count()) await box.check(); };
const byName = async (last) => (await admin("GET", `/admin/reservations?q=${encodeURIComponent(last)}`)).body.items;
const buy = async (page, slug, { currency, direct = false } = {}) => {
  await go(page, `/products/${slug}`);
  if (currency) { const other = page.getByRole("button", { name: new RegExp(currency) }); if (await other.count()) { await other.first().click(); await settle(page); } }
  await click(page, direct ? "Acheter maintenant" : "Ajouter au panier");
};
const confirmationReference = async (page) => {
  await page.waitForURL(/\/reserve\/confirmation\//, { timeout: 20000 });
  await settle(page);
  return decodeURIComponent(new URL(page.url()).pathname.split("/").pop());
};
/** The staff steps shared by every order up to "ready". */
const toReady = async (reference, delivery) => {
  await openOrder(reference);
  await act("Confirmer");
  await act("Commencer la préparation");
  await act(delivery ? "Marquer prête à expédier" : "Marquer prête à retirer");
};
const tracking = async (page, reference) => { await go(page, `/reservations/${reference}`); return bodyText(page); };

// ------------------------------------------------------------------ H: staff sets delivery up
await scenario("H. Staff creates a zone and opens delivery", async () => {
  await snap(staff, "admin-delivery-empty");
  await staff.getByRole("link", { name: "Nouvelle zone" }).first().click();
  await settle(staff);
  await staff.getByLabel("Nom de la zone").fill("Port-au-Prince centre");
  await staff.getByLabel("Département").selectOption({ label: "Ouest" });
  await pick(staff, "Commune", "Port-au-Prince");
  for (const [currency, fee] of [["HTG", "250"], ["USD", "5"]]) {
    const box = staff.getByRole("checkbox", { name: `Livrer les commandes en ${currency}` });
    if (!(await box.isChecked())) await box.check();
    await staff.getByLabel(`Frais (${currency})`).fill(fee);
  }
  await staff.getByLabel("Délai le plus court (jours)").fill("1");
  await staff.getByLabel("Délai le plus long (jours)").fill("2");
  await snap(staff, "admin-zone-new");
  await click(staff, "Créer la zone");
  await staff.waitForURL(/\/admin\/delivery$/);
  await settle(staff);
  await click(staff, "Activer la livraison");
  if (await staff.getByRole("dialog").count()) { await staff.getByRole("dialog").getByRole("button").last().click(); await settle(staff); }
  await until(async () => (await bodyText(staff)).includes("Désactiver la livraison"), { timeout: 10000 });
  await snap(staff, "admin-delivery-on");
  await go(staff, "/admin/settings");
  await staff.getByRole("checkbox", { name: "Accepter les espèces à la livraison" }).check();
  await click(staff, "Enregistrer les paiements");
  await snap(staff, "admin-settings-payments");
  const info = await (await fetch(`${env.API}/api/v1/store/delivery`)).json();
  check("the public store lists the new zone with its fees", info.enabled === true && info.zones.some((z) => z.name === "Port-au-Prince centre" && z.rates.length === 2), JSON.stringify(info).slice(0, 160));
});

// ------------------------------------------------------------------ A: card + home delivery
let paidSession = null;
await scenario("A. Online payment (fake gateway) and home delivery, to Delivered", async () => {
  const { ctx, page } = await newPage(browser);
  const last = `Alpha${run}`;
  await go(page, "/");
  await snap(page, "home-desktop");
  await buy(page, "marteau-de-menuisier", { currency: "USD" });
  await snap(page, "product-added-desktop");
  await go(page, "/cart");
  await snap(page, "cart-desktop");
  await go(page, "/reserve");
  await contact(page, last, uniqPhone());
  await choose(page, "fulfillment", "Livraison à domicile");
  await address(page, "Ouest", "Port-au-Prince");
  check("the zone's fee is shown at checkout", /5,00\s?USD/.test(await page.getByTestId("delivery-available").innerText()));
  await snap(page, "checkout-delivery-desktop");
  await click(page, "Continuer vers le paiement");
  const offered = await methodsShown(page);
  check("delivery in USD offers card and cash on delivery, not cash at pickup", /Carte/.test(offered) && /à la livraison/.test(offered) && !/au retrait/.test(offered), offered);
  check("both ways are offered side by side: pay online now, or order now and pay later",
    /Payer en ligne maintenant/.test(await page.getByTestId("pay-online").innerText()) && /Commander maintenant, payer plus tard/.test(await page.getByTestId("pay-later").innerText()));
  await choose(page, "payment-method", "Carte");
  await snap(page, "checkout-payment-desktop");
  await click(page, "Vérifier ma commande");
  await accept(page);
  check("the review total is products plus delivery", /20,00\s?USD/.test(await page.getByTestId("order-total").first().innerText()), await page.getByTestId("order-total").first().innerText());
  await snap(page, "checkout-review-desktop");
  await page.getByRole("button", { name: "Commander et payer par carte" }).click();
  await page.waitForURL(new RegExp(`^${FAKE}/pay/`), { timeout: 20000 });
  paidSession = new URL(page.url()).pathname.split("/").pop();
  const reference = (await byName(last))[0].reference;
  check("the order exists but is not paid before the gateway answers", (await order(reference)).balances[0].paid === "0.00");
  await page.getByRole("button", { name: "Pay (success)" }).click();
  await page.waitForURL(new RegExp(`^${env.WEB}`), { timeout: 20000 });
  await until(async () => (await order(reference)).paymentStatus === "PAID", { timeout: 15000 });
  await settle(page);
  await snap(page, "payment-return-desktop");
  await toReady(reference, true);
  await act("Marquer en livraison");
  check("I. tracking shows the order out for delivery", /En livraison|En cours de livraison|en route/i.test(await tracking(page, reference)));
  await snap(page, "tracking-out-for-delivery-desktop");
  await openOrder(reference);
  await snap(staff, "admin-order-out-for-delivery");
  await act("Confirmer la livraison");
  const done = await order(reference);
  check("the order is completed", done.status === "COLLECTED", `${done.status} ${done.fulfillmentStatus}`);
  check("I. tracking shows the order delivered", /Livrée/.test(await tracking(page, reference)));
  await snap(page, "tracking-delivered-desktop");
  const replay = await (await fetch(`${FAKE}/control/replay/${paidSession}`, { method: "POST" })).json();
  const after = await order(reference);
  check("a repeated gateway notification records no second payment", after.balances[0].paid === done.balances[0].paid, `${replay.webhookStatus} ${after.balances[0].paid}`);
  await ctx.close();
});

// ------------------------------------------------------------------ B: cash on delivery, Buy Now
await scenario("B. Cash on delivery (Buy now), to Delivered", async () => {
  const { ctx, page } = await newPage(browser);
  const last = `Bravo${run}`;
  await buy(page, "casserole-en-aluminium", { direct: true });
  await page.waitForURL(/\/reserve$/);
  check("Buy now put the article in the cart and opened checkout", /Casserole en aluminium/.test(await bodyText(page)));
  await contact(page, last, uniqPhone());
  await choose(page, "fulfillment", "Livraison à domicile");
  await address(page, "Ouest", "Port-au-Prince");
  await click(page, "Continuer vers le paiement");
  const offered = await methodsShown(page);
  check("an HTG order does not offer card (the fake account cannot charge HTG)", !/Carte/.test(offered), offered);
  await choose(page, "payment-method", "à la livraison");
  await click(page, "Vérifier ma commande");
  await accept(page);
  await click(page, "Passer la commande");
  const reference = await confirmationReference(page);
  check("the confirmation says cash is due at delivery", /à la livraison/.test(await bodyText(page)));
  await snap(page, "confirmation-cod-desktop");
  await toReady(reference, true);
  await act("Marquer en livraison");
  await staff.getByRole("button", { name: "Enregistrer le paiement", exact: true }).click();
  await staff.getByRole("dialog").getByRole("button").last().click();
  await staff.getByRole("dialog").waitFor({ state: "detached" });
  await settle(staff);
  await act("Confirmer la livraison");
  const done = await order(reference);
  check("delivered and paid in cash on delivery", done.status === "COLLECTED" && done.paymentStatus === "PAID" && done.paymentMethod === "CASH_ON_DELIVERY", `${done.status} ${done.paymentStatus} ${done.paymentMethod}`);
  await ctx.close();
});

// ------------------------------------------------------------------ C: card + pickup
await scenario("C. Online payment (fake gateway) and store pickup, to Collected", async () => {
  const { ctx, page } = await newPage(browser);
  const last = `Charlie${run}`;
  await buy(page, "marteau-de-menuisier", { currency: "USD", direct: true });
  await contact(page, last, uniqPhone());
  await choose(page, "fulfillment", "Retrait au magasin");
  await click(page, "Continuer vers le paiement");
  await choose(page, "payment-method", "Carte");
  await click(page, "Vérifier ma commande");
  await accept(page);
  await page.getByRole("button", { name: "Commander et payer par carte" }).click();
  await page.waitForURL(new RegExp(`^${FAKE}/pay/`), { timeout: 20000 });
  await page.getByRole("button", { name: "Pay (success)" }).click();
  await page.waitForURL(new RegExp(`^${env.WEB}`), { timeout: 20000 });
  const reference = (await byName(last))[0].reference;
  await until(async () => (await order(reference)).paymentStatus === "PAID", { timeout: 15000 });
  await toReady(reference, false);
  await act("Terminer le retrait");
  check("collected", (await order(reference)).status === "COLLECTED");
  check("tracking shows the order collected", /Retirée/.test(await tracking(page, reference)));
  await ctx.close();
});

// ------------------------------------------------------------------ D + E on a phone
await scenario("E then D (phone). Outside every zone: explained, pickup offered; cash at pickup, to Collected", async () => {
  const { ctx, page } = await newPage(browser, { width: 390, height: 844 });
  const last = `Delta${run}`;
  await go(page, "/");
  await snap(page, "home-phone");
  await go(page, "/products/tapis-de-sol");
  await snap(page, "product-phone");
  await click(page, "Ajouter au panier");
  await go(page, "/cart");
  await snap(page, "cart-phone");
  await go(page, "/reserve");
  await contact(page, last, uniqPhone());
  await choose(page, "fulfillment", "Livraison à domicile");
  await address(page, "Nord", "Cap-Haïtien");
  check("outside the zones the reason is given", /pas encore proposée à cette adresse/.test(await page.getByTestId("delivery-unavailable").innerText()));
  check("no way to continue with that delivery", await page.getByRole("button", { name: "Continuer vers le paiement" }).isDisabled());
  await snap(page, "checkout-outside-zone-phone");
  await click(page, "Retirer au magasin");
  await click(page, "Continuer vers le paiement");
  const offered = await methodsShown(page);
  check("pickup in HTG offers cash at pickup, not cash on delivery", /au retrait/.test(offered) && !/à la livraison/.test(offered), offered);
  await choose(page, "payment-method", "au retrait");
  await snap(page, "checkout-payment-phone");
  await click(page, "Vérifier ma commande");
  await accept(page);
  await snap(page, "checkout-review-phone");
  await click(page, "Passer la commande");
  const reference = await confirmationReference(page);
  await snap(page, "confirmation-pickup-phone");
  await toReady(reference, false);
  check("I. tracking shows the order ready to collect", /Prête/.test(await tracking(page, reference)));
  await snap(page, "tracking-ready-phone");
  await openOrder(reference);
  await staff.getByRole("button", { name: "Enregistrer le paiement", exact: true }).click();
  await staff.getByRole("dialog").getByRole("button").last().click();
  await staff.getByRole("dialog").waitFor({ state: "detached" });
  await settle(staff);
  await act("Terminer le retrait");
  const done = await order(reference);
  check("collected and paid at pickup", done.status === "COLLECTED" && done.paymentStatus === "PAID" && done.paymentMethod === "CASH_AT_PICKUP", `${done.status} ${done.paymentStatus} ${done.paymentMethod}`);
  await go(page, "/info/delivery");
  await snap(page, "delivery-info-phone");
  await ctx.close();
});

// ------------------------------------------------------------------ G: failed card payment
await scenario("G. Failed card payment: retry, then another method, one order only", async () => {
  const { ctx, page } = await newPage(browser);
  const last = `Golf${run}`;
  await buy(page, "marteau-de-menuisier", { currency: "USD", direct: true });
  await contact(page, last, uniqPhone());
  await choose(page, "fulfillment", "Livraison à domicile");
  await address(page, "Ouest", "Port-au-Prince");
  await click(page, "Continuer vers le paiement");
  await choose(page, "payment-method", "Carte");
  await click(page, "Vérifier ma commande");
  await accept(page);
  await page.getByRole("button", { name: "Commander et payer par carte" }).click();
  await page.waitForURL(new RegExp(`^${FAKE}/pay/`), { timeout: 20000 });
  await page.getByRole("button", { name: "Pay (payment fails)" }).click();
  await page.waitForURL(new RegExp(`^${env.WEB}`), { timeout: 20000 });
  await settle(page);
  const reference = (await byName(last))[0].reference;
  check("a failed payment records no money", (await order(reference)).balances[0].paid === "0.00");
  await snap(page, "payment-failed-desktop");
  const text = await tracking(page, reference);
  check("tracking says the order is not paid", !/Payée\b/.test(text) && /(pas|non)\s+(encore\s+)?pay|échoué|n'a pas abouti|à payer/i.test(text), text.slice(0, 0));
  await snap(page, "tracking-unpaid-card-desktop");
  check("tracking offers to pay the same order again", await page.getByRole("button", { name: /Payer en ligne/ }).isVisible());
  await page.getByRole("button", { name: /Payer en ligne/ }).click();
  await page.waitForURL(new RegExp(`^${FAKE}/pay/`), { timeout: 20000 });
  check("retrying creates no second order", (await byName(last)).length === 1);
  await page.getByRole("button", { name: "Pay (payment fails)" }).click();
  await page.waitForURL(new RegExp(`^${env.WEB}`), { timeout: 20000 });
  await tracking(page, reference);
  await click(page, "Changer de moyen de paiement");
  await choose(page, `change-${reference}`, "à la livraison");
  await page.getByTestId("change-payment").getByRole("button", { name: "Utiliser ce moyen" }).click();
  await until(async () => (await order(reference)).paymentMethod === "CASH_ON_DELIVERY", { timeout: 15000 });
  check("the same order now pays cash on delivery", (await byName(last)).length === 1);
  await ctx.close();
});

// ------------------------------------------------------------------ F: a disabled method
await scenario("F. A disabled payment method is neither shown nor accepted", async () => {
  await go(staff, "/admin/settings");
  const box = staff.getByRole("checkbox", { name: "Accepter les espèces au retrait" });
  await box.uncheck();
  await click(staff, "Enregistrer les paiements");
  const { ctx, page } = await newPage(browser);
  const last = `Foxtrot${run}`;
  await buy(page, "tapis-de-sol", { direct: true });
  await contact(page, last, uniqPhone());
  await choose(page, "fulfillment", "Retrait au magasin");
  await click(page, "Continuer vers le paiement");
  await settle(page);
  check("cash at pickup is not offered once disabled", !/Espèces au retrait/.test(await bodyText(page)));
  const product = await (await fetch(`${env.API}/api/v1/products/tapis-de-sol`)).json();
  const policies = await (await fetch(`${env.API}/api/v1/store/policies`)).json();
  // Cash at pickup is the order request's default (`PAY_LATER`, or no method at all): both spellings must be refused while it is switched off.
  for (const [label, field] of [["PAY_LATER", { paymentMethod: "PAY_LATER" }], ["no method", {}]]) {
    const forced = await fetch(`${env.API}/api/v1/reservations`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ lines: [{ productId: product.id, quantity: 1, currency: "HTG" }], contact: { firstName: "Marie", lastName: last, dialCode: "+509", phone: uniqPhone() }, locale: "fr", acknowledgedTerms: policies.termsRequired === true, ...field }) });
    const problem = await forced.json();
    check(`the server refuses an order that asks for it anyway (${label})`, forced.status === 422 && /^payment_method_/.test(problem.code ?? ""), `${forced.status} ${problem.code}`);
  }
  await ctx.close();
  await go(staff, "/admin/settings");
  await staff.getByRole("checkbox", { name: "Accepter les espèces au retrait" }).check();
  await click(staff, "Enregistrer les paiements");
});

// ------------------------------------------------------------------ L + M: the shop changes while the customer is checking out
/** The zone staff created in scenario H, read back through the staff API. */
const theZone = async () => (await admin("GET", "/admin/delivery/zones")).body.zones.find((z) => z.name === "Port-au-Prince centre");
const setZoneFee = async (currency, fee) => {
  const zone = await theZone();
  const body = { name: zone.name, status: zone.status, areas: zone.areas, rates: zone.rates.map((r) => (r.currency === currency ? { ...r, fee } : r)), minDays: zone.minDays, maxDays: zone.maxDays, deliveryDays: zone.deliveryDays, notes: zone.notes ?? {}, version: zone.version };
  return admin("PUT", `/admin/delivery/zones/${zone.id}`, body);
};

await scenario("L. The delivery fee changes while the customer is at checkout: nothing is charged unseen", async () => {
  const { ctx, page } = await newPage(browser, { width: 390, height: 844 });
  const last = `Lima${run}`;
  await buy(page, "casserole-en-aluminium");
  await go(page, "/reserve");
  await contact(page, last, uniqPhone());
  await choose(page, "fulfillment", "Livraison à domicile");
  await address(page, "Ouest", "Port-au-Prince");
  const shown = await page.getByTestId("delivery-available").innerText();
  check("the customer sees the zone's current fee", /250,00\s?HTG/.test(shown), shown);
  await click(page, "Continuer vers le paiement");
  await methodsShown(page);
  await choose(page, "payment-method", "à la livraison");
  await click(page, "Vérifier ma commande");
  await accept(page);
  const changed = await setZoneFee("HTG", "300.00");   // staff change the fee while the customer is on the last step
  check("staff can change the zone's fee while orders are being placed", changed.status === 200, String(changed.status));
  await click(page, "Passer la commande");
  await until(async () => /frais de livraison ont changé/i.test(await bodyText(page)), { timeout: 15000 });
  check("the customer is told the fee changed and no order was created", (await byName(last)).length === 0);
  check("the new fee is shown before anything is confirmed", /300,00\s?HTG/.test(await page.getByTestId("delivery-available").innerText()));
  await snap(page, "checkout-fee-changed-phone");
  await click(page, "Continuer vers le paiement");
  await methodsShown(page);
  await choose(page, "payment-method", "à la livraison");
  await click(page, "Vérifier ma commande");
  await accept(page);
  await click(page, "Passer la commande");
  const reference = await confirmationReference(page);
  const placed = await order(reference);
  check("the order carries the fee the customer saw last", placed.delivery.fee === "300.00", JSON.stringify(placed.delivery ?? {}).slice(0, 120));
  check("exactly one order exists for this customer", (await byName(last)).length === 1);
  await setZoneFee("HTG", "250.00");
  const later = await order(reference);
  check("changing the fee afterwards does not touch the placed order", later.delivery.fee === placed.delivery.fee, `${placed.delivery.fee} -> ${later.delivery.fee}`);
  await ctx.close();
});

await scenario("M. The last unit is sold while the customer is at checkout: no order, a clear message", async () => {
  const { ctx, page } = await newPage(browser, { width: 390, height: 844 });
  const last = `Mike${run}`;
  const product = (await admin("GET", "/admin/products?q=casserole-en-aluminium")).body.items[0] ?? (await admin("GET", "/admin/products?q=Casserole")).body.items[0];
  const position = (await admin("GET", `/admin/inventory?productId=${product.id}&size=50`)).body.items.find((i) => i.variantId == null);
  const onHand = position.onHand;
  await buy(page, "casserole-en-aluminium");
  await go(page, "/reserve");
  await contact(page, last, uniqPhone());
  await choose(page, "fulfillment", "Retrait au magasin");
  await click(page, "Continuer vers le paiement");
  await methodsShown(page);
  await choose(page, "payment-method", "au retrait");
  await click(page, "Vérifier ma commande");
  await accept(page);
  const gone = await admin("POST", `/admin/inventory/${position.id}/adjustments`, { type: "RECOUNT", quantity: 0, reason: "COUNT", note: "e2e: the last unit was sold" }, key());
  check("stock can be set to zero while the customer is on the last step", gone.status === 201, String(gone.status));
  await click(page, "Passer la commande");
  await until(async () => /stock ne suffit plus|n'est plus disponible/i.test(await bodyText(page)), { timeout: 15000 });
  check("the customer is told nothing was ordered, and no order exists", /aucune commande n'a été créée/i.test(await bodyText(page)) && (await byName(last)).length === 0);
  await snap(page, "checkout-stock-gone-phone");
  const back = await admin("POST", `/admin/inventory/${position.id}/adjustments`, { type: "RECOUNT", quantity: onHand, reason: "COUNT", note: "e2e: stock restored" }, key());
  check("the stock is restored for the other journeys", back.status === 201, String(back.status));
  await ctx.close();
});

// ------------------------------------------------------------------ J + K: the switches staff have over how orders are paid
/** Sets payment switches on the settings screen; the others stay as they are. */
const paymentSwitches = async (wanted) => {
  await go(staff, "/admin/settings");
  for (const [name, on] of Object.entries(wanted)) await staff.getByRole("checkbox", { name }).setChecked(on);
  await click(staff, "Enregistrer les paiements");
};
const CARD = "Proposer la carte en ligne", AT_PICKUP = "Accepter les espèces au retrait", ON_DELIVERY = "Accepter les espèces à la livraison";

await scenario("J. Online payment switched off: orders are still placed and paid on receipt", async () => {
  await paymentSwitches({ [CARD]: false });
  await snap(staff, "admin-settings-card-off");
  for (const [last, receive, cash, method, due] of [[`Juliet${run}`, "Livraison à domicile", "à la livraison", "CASH_ON_DELIVERY", "À payer à la livraison"], [`Kilo${run}`, "Retrait au magasin", "au retrait", "CASH_AT_PICKUP", "À payer au retrait"]]) {
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 });
    await buy(page, "marteau-de-menuisier", { currency: "USD", direct: true });   // the currency card could charge
    await contact(page, last, uniqPhone());
    await choose(page, "fulfillment", receive);
    if (method === "CASH_ON_DELIVERY") await address(page, "Ouest", "Port-au-Prince");
    await click(page, "Continuer vers le paiement");
    await methodsShown(page);
    check(`${method}: only "order now, pay later" is shown`, (await page.getByTestId("pay-online").count()) === 0 && (await page.getByTestId("pay-later").count()) === 1);
    await choose(page, "payment-method", cash);
    await snap(page, `checkout-pay-later-${method.toLowerCase()}-phone`);
    await click(page, "Vérifier ma commande");
    await accept(page);
    check(`${method}: the review says nothing is paid now`, /Rien à payer maintenant/.test(await bodyText(page)));
    await click(page, "Passer la commande");
    const reference = await confirmationReference(page);
    const placed = await order(reference);
    const attempts = (await admin("GET", `/admin/payment-attempts?reservationId=${placed.id}`)).body.items;
    check(`${method}: the order is unpaid and no online payment was started`, placed.paymentStatus === "UNPAID" && placed.paymentMethod === method && attempts.length === 0, `${placed.paymentStatus} ${placed.paymentMethod} ${attempts.length}`);
    const text = await tracking(page, reference);
    check(`${method}: tracking says when it is paid, not that a payment failed`, text.includes(due) && !/Non payée|échoué/.test(text));
    await snap(page, `tracking-pay-later-${method.toLowerCase()}-phone`);
    await ctx.close();
  }
  await paymentSwitches({ [CARD]: true });
});

await scenario("K. Every payment method off: no store-wide notice, checkout offers nothing to pay with, and no order is taken", async () => {
  await paymentSwitches({ [CARD]: false, [AT_PICKUP]: false, [ON_DELIVERY]: false });
  const before = (await admin("GET", "/admin/reservations?size=1")).body.totalItems;
  const { ctx, page } = await newPage(browser, { width: 390, height: 844 });
  await buy(page, "tapis-de-sol");   // browsing and the cart still work
  await go(page, "/cart");
  // Owner decision 2026-12-11: the storefront never broadcasts a suspension; the customer reaches checkout and the payment step says no method is offered.
  check("the cart shows no suspension notice", (await page.getByTestId("ordering-closed").count()) === 0 && !/suspendu/i.test(await bodyText(page)));
  check("checkout can be reached from the cart", await page.getByRole("link", { name: "Passer à la caisse" }).isVisible());
  await snap(page, "cart-no-payment-method-phone");
  await go(page, "/reserve");
  await contact(page, `Lima${run}`, uniqPhone());
  await choose(page, "fulfillment", "Retrait au magasin");
  await click(page, "Continuer vers le paiement");
  await until(async () => /rien n'a été envoyé/.test(await bodyText(page)), { timeout: 10000 });
  check("a direct visit to checkout cannot place the order either", await page.getByRole("button", { name: "Vérifier ma commande" }).isDisabled());
  await snap(page, "checkout-no-payment-method-phone");
  const after = (await admin("GET", "/admin/reservations?size=1")).body.totalItems;
  check("no order was created", typeof before === "number" && after === before, `${before} -> ${after}`);
  await ctx.close();
  await paymentSwitches({ [CARD]: true, [AT_PICKUP]: true, [ON_DELIVERY]: true });
});

// ------------------------------------------------------------------ the administration screens, desktop and phone
await scenario("Administration screens", async () => {
  for (const [path, name] of [["/admin/dashboard", "admin-dashboard"], ["/admin/reservations", "admin-orders"], ["/admin/delivery", "admin-delivery"]]) {
    await go(staff, path);
    await snap(staff, name);
  }
  await staff.getByRole("link", { name: /Ouvrir la zone Port-au-Prince centre/ }).first().click();
  await snap(staff, "admin-zone-edit");
  const zonePath = new URL(staff.url()).pathname;
  await staff.setViewportSize({ width: 390, height: 844 });
  for (const [path, name] of [["/admin/dashboard", "admin-dashboard-phone"], ["/admin/reservations", "admin-orders-phone"], ["/admin/delivery", "admin-delivery-phone"], [zonePath, "admin-zone-edit-phone"]]) {
    await go(staff, path);
    await snap(staff, name);
  }
});

check("no page or console errors during the journeys", pageErrors.length === 0, pageErrors.slice(0, 4).join(" || "));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
