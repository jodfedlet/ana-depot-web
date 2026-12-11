/**
 * PAYMENT MESSAGING across the storefront — LOCAL STACK (real web build + real API for the catalog). The payment CAPABILITY answers (`GET /api/v1/store/payment-options`, and the method list of
 * `POST /store/checkout-quote`) are STUBBED in the browser to drive every state, so this proves the FRONTEND's wording and behaviour for each state (label: MOCK capability response).
 * The backend's own states are proved by `OnlinePaymentIntegrationTest` and `OrderDeliveryApiIntegrationTest` (real PostgreSQL + security chain).
 *
 * States: all (card, MonCash, both cash methods) · cash (cash at pickup only) · down (provider unreachable) · closed (no way to receive an order) · unreachable (the capability call fails).
 * Rule under test: a way to pay is named ONLY when the backend lists it; with no list, the wording stays true whatever the store offers.
 * Rewritten for the online store (owner, 2026-12-10): the former two-variant wording ("pay at pickup" / "card once ready") no longer exists.
 * Run: `npm run e2e:payment-messaging` (same setup as e2e/storefront/README.md; no staff login needed beyond the seed).
 */
import { check, env, launch, newPage, overflow, pageErrors, publicApi, results, section, settle, shot, bodyText } from "./lib.mjs";

const browser = await launch();
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script`, false, `${String(e.message).split("\n")[0]} @ ${(String(e.stack).match(/messaging\.mjs:(\d+)/) ?? [])[1] ?? "?"}`); } };
const norm = (t) => t.replace(/[  ]/g, " ");

const BOTH_WAYS = ["PICKUP", "DELIVERY"];
const method = (name, fulfillments = BOTH_WAYS, currencies = ["HTG", "USD"]) => ({ method: name, fulfillments, currencies });
const cashOnly = { online: null, atPickup: { available: true }, summary: "PICKUP_ONLY", methods: [method("CASH_AT_PICKUP", ["PICKUP"])], fulfillment: { pickup: true, delivery: false }, manualMethods: [] };
const STATES = {
  all: {
    online: { provider: "STRIPE", currencies: ["USD"] }, onlineStatus: "AVAILABLE", atPickup: { available: true }, summary: "BOTH", fulfillment: { pickup: true, delivery: true }, manualMethods: ["MONCASH"],
    methods: [method("STRIPE_CHECKOUT", BOTH_WAYS, ["USD"]), method("MONCASH", BOTH_WAYS, ["HTG"]), method("CASH_ON_DELIVERY", ["DELIVERY"]), method("CASH_AT_PICKUP", ["PICKUP"])],
  },
  cash: { ...cashOnly, onlineStatus: "DISABLED" },
  down: { ...cashOnly, onlineStatus: "TEMPORARILY_UNAVAILABLE" },
  closed: { online: null, onlineStatus: "DISABLED", atPickup: { available: false }, summary: "NONE", methods: [], fulfillment: { pickup: false, delivery: false }, manualMethods: [] },
  unreachable: null,
};
async function stub(page, state) {
  await page.route("**/api/v1/store/payment-options", (route) => {
    const body = STATES[state];
    const cors = { "Access-Control-Allow-Origin": "*" };
    if (body === null) return route.fulfill({ status: 500, headers: cors, contentType: "application/json", body: JSON.stringify({ code: "internal_error", status: 500 }) });
    return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
  });
}
/** Every name a way to pay is shown under; `listed` states which of them the stubbed server offers. */
const NAMES = {
  fr: { card: /carte en ligne|par carte|Stripe/i, moncash: /MonCash/, natcash: /NatCash/, delivery: /Espèces à la livraison/, pickup: /Espèces au retrait/ },
  ht: { card: /kat sou entènèt|ak kat\b|Stripe/i, moncash: /MonCash/, natcash: /NatCash/, delivery: /Lajan kach nan livrezon/, pickup: /Lajan kach lè w vin pran l/ },
};
const NOTICE = {
  fr: { all: "Paiement en ligne : Carte en ligne (Stripe) · USD, MonCash. Ou commandez maintenant et payez plus tard : Espèces à la livraison, Espèces au retrait.", cash: "Commandez maintenant, payez plus tard : Espèces au retrait.", generic: "Les moyens de paiement proposés sont affichés au moment de commander." },
  ht: { all: "Peman sou entènèt : Kat sou entènèt (Stripe) · USD, MonCash. Oswa kòmande kounye a epi peye pita : Lajan kach nan livrezon, Lajan kach lè w vin pran l.", cash: "Kòmande kounye a, peye pita : Lajan kach lè w vin pran l.", generic: "W ap wè mwayen pou peye yo lè w ap kòmande." },
};
const LISTED = { all: ["card", "moncash", "delivery", "pickup"], cash: ["pickup"], down: ["pickup"], closed: [], unreachable: [] };
const expectedNotice = (lang, state) => NOTICE[lang][state === "all" ? "all" : state === "cash" || state === "down" ? "cash" : "generic"];
const unlisted = (lang, state, text) => Object.entries(NAMES[lang]).filter(([key, re]) => !LISTED[state].includes(key) && re.test(text)).map(([key]) => key);

const products = (await publicApi("/products?size=30")).items ?? [];
const plain = products.find((p) => !(p.variants ?? []).length && p.availability !== "OUT_OF_STOCK" && (p.prices ?? []).length > 0); // it must be purchasable: the check adds it to the cart
if (!plain) { console.error("seed the catalog first (e2e/storefront/seed.py)"); process.exit(2); }

async function withState(state, lang, width, fn) {
  const { ctx, page } = await newPage(browser, { width, height: width > 600 ? 900 : 844, serviceWorkers: "block" });
  await stub(page, state);
  try { await fn(page); } finally { await ctx.close(); }
}
const ADD = { fr: "Ajouter au panier", ht: "Mete nan panye" };

for (const lang of ["fr", "ht"]) {
  for (const state of Object.keys(STATES)) {
    await run(`${lang}/${state}`, async () => {
      section(`${lang} — payment state "${state}" (capability response stubbed)`);
      const surface = async (page, name) => {
        const body = norm(await bodyText(page));
        // a closed store may hide the sentence altogether; when it is open the sentence must be exactly the server's list
        if (state !== "closed") check(`${name}: the payment sentence matches the server's list`, body.includes(expectedNotice(lang, state)), body.slice(0, 200));
        const wrong = unlisted(lang, state, body);
        check(`${name}: names no way to pay the server did not list`, wrong.length === 0, wrong.join(", "));
      };
      await withState(state, lang, 1280, async (page) => {
        await page.goto(`${env.WEB}/?lang=${lang}`); await settle(page, 1200);
        const head = norm(await page.locator("header").first().innerText());
        check("home has no announcement bar about paying", !/payez au magasin|peye nan magazen/i.test(head), head.slice(0, 160));
        await surface(page, "home");
      });
      await withState(state, lang, 1280, async (page) => {
        await page.goto(`${env.WEB}/products/${plain.slug}?lang=${lang}`); await settle(page, 1000);
        await surface(page, "product page");
        await page.getByRole("button", { name: ADD[lang] }).first().click(); await settle(page, 500);
        await page.goto(`${env.WEB}/cart`); await settle(page, 1000);
        await surface(page, "cart");
        await page.goto(`${env.WEB}/info/how-it-works`); await settle(page, 1000);
        await surface(page, "how-it-works page");
        if (lang !== "fr" || state === "closed") return;
        // checkout: the choices are those of the quote, nothing is chosen for the customer when there is more than one
        const offered = state === "all" ? ["STRIPE_CHECKOUT", "MONCASH", "CASH_AT_PICKUP"] : ["CASH_AT_PICKUP"];
        await page.route("**/api/v1/store/checkout-quote", async (route) => {
          if (route.request().method() !== "POST") return route.continue();
          const response = await route.fetch();
          return route.fulfill({ response, json: { ...(await response.json()), paymentMethods: offered } });
        });
        await page.goto(`${env.WEB}/reserve`); await settle(page, 800);
        await page.getByLabel("Prénom").fill("Msg"); await page.getByLabel("Nom", { exact: true }).fill("Check"); await page.getByLabel("Téléphone").fill("3700" + String(Math.floor(Math.random() * 9000 + 1000)));
        await page.getByRole("button", { name: "Continuer vers la réception" }).click(); await settle(page, 800);
        await page.getByRole("button", { name: "Continuer vers le paiement" }).click(); await settle(page, 800);
        const radios = page.locator('input[name="payment-method"]');
        const labels = norm((await page.locator('label:has(input[name="payment-method"])').allInnerTexts()).join(" | "));
        check("checkout offers exactly the quoted ways to pay", (await radios.count()) === offered.length, `${await radios.count()} | ${labels}`);
        check("checkout shows a card only when it is quoted", NAMES.fr.card.test(labels) === offered.includes("STRIPE_CHECKOUT"), labels);
        const checked = await page.locator('input[name="payment-method"]:checked').count();
        check("with several ways to pay none is preselected; a single one is", checked === (offered.length === 1 ? 1 : 0), String(checked));
      });
    });
  }
}

await run("layout", async () => {
  section("Home page at desktop and mobile widths (every method / cash only)");
  for (const [state, width, name] of [["all", 1280, "d-all"], ["all", 390, "m-all"], ["cash", 1280, "d-cash"], ["cash", 390, "m-cash"]]) {
    await withState(state, "fr", width, async (page) => {
      await page.goto(`${env.WEB}/`); await settle(page, 1500);
      check(`home ${name}: no horizontal scroll`, (await overflow(page)) <= 0, String(await overflow(page)));
      await shot(page, `payment-msg-home-${name}`);
    });
  }
});

await run("a11y-nobrowser-errors", async () => {
  check("no browser errors during the run", pageErrors.filter((e) => !/500|Failed to fetch|payment-options|internal_error/.test(e)).length === 0, pageErrors.slice(0, 2).join(" | "));
});

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
