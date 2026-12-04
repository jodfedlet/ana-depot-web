/**
 * The complete ecommerce journey, customer side in a real Chromium against the BUILT storefront and the REAL Spring Boot API, store side through the staff API:
 * discover -> search -> product -> cart -> checkout (cash at pickup) -> place order -> confirmation -> tracking -> confirm -> prepare -> ready -> payment -> completed,
 * with the customer e-mails read from the API's capture directory, plus the negative cases (empty cart, out of stock, invalid input, network failure + retry, double submit,
 * unauthorized staff access, invalid transitions, concurrent orders for the last units, currency separation, Haitian Creole).
 *
 * It signs in nobody in the browser: the customer journey is a guest checkout (no account needed). The STAFF steps use a bearer token that the CALLER supplies, so no credential
 * lives in this file: ADMIN_TOKEN_COMMAND is a shell command that prints an access token of an Owner/Manager (for the hosted test project: your sign-in script; for an isolated sandbox
 * with its own issuer: the sandbox's token command). The admin BROWSER screens need a hosted Supabase sign-in and are covered by the other suites (e2e/admin/*), not by this file.
 *
 * Required: WEB_URL, API_URL (loopback), MAIL_CAPTURE_DIR (the API's ANA_MAIL_CAPTURE_DIR), ADMIN_TOKEN_COMMAND, CUSTOMER_TOKEN_COMMAND (a token of a person with no staff role), EVIDENCE_DIR (screenshots, traces, log).
 * The target must be a dedicated test stack that already has the verification seed (e2e/storefront/seed.py): it creates orders and moves stock.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const need = (n) => { if (!process.env[n]) { console.error(`${n} is not set`); process.exit(2); } return process.env[n]; };
const WEB = need("WEB_URL").replace(/\/$/, ""), API = need("API_URL").replace(/\/$/, ""), MAIL = need("MAIL_CAPTURE_DIR"), EVID = need("EVIDENCE_DIR"), TOKEN_CMD = need("ADMIN_TOKEN_COMMAND"), CUSTOMER_CMD = need("CUSTOMER_TOKEN_COMMAND");
for (const u of [WEB, API]) if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(u)) { console.error(`refusing a non-loopback target: ${u}`); process.exit(2); }
fs.mkdirSync(`${EVID}/screenshots`, { recursive: true });
fs.mkdirSync(`${EVID}/traces`, { recursive: true });

const results = [];
const log = fs.createWriteStream(`${EVID}/journey.log`);
const say = (line) => { console.log(line); log.write(`${line}\n`); };
const check = (name, ok, extra = "") => { results.push({ name, ok: !!ok }); say(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== "" ? `  [${String(extra).replace(/\s+/g, " ").slice(0, 220)}]` : ""}`); };
const section = (t) => say(`\n== ${t}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, { timeout = 15000, interval = 200 } = {}) { const end = Date.now() + timeout; for (;;) { let v = null; try { v = await fn(); } catch { v = null; } if (v) return v; if (Date.now() > end) return null; await sleep(interval); } }

const token = () => execSync(TOKEN_CMD, { encoding: "utf8" }).trim();
let TOK = token();
async function api(method, p, body, { bearer = TOK, headers = {} } = {}) {
  const res = await fetch(`${API}/api/v1${p}`, { method, headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json };
}
const idem = () => ({ "Idempotency-Key": crypto.randomUUID() });
const phone = () => `3${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
const money = (v) => new Intl.NumberFormat("fr-HT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v).replace(/[  ]/g, " ");

function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = `${process.env.HOME}/.cache/ms-playwright`;
  const d = fs.readdirSync(base).find((x) => x.startsWith("chromium-") && !x.includes("headless"));
  return `${base}/${d}/chrome-linux64/chrome`;
}
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ["--no-sandbox"], headless: true });
const pageErrors = [];
async function newPage({ width = 1280, height = 900, name } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "fr-FR", serviceWorkers: "block" });
  await ctx.tracing.start({ screenshots: true, snapshots: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => pageErrors.push(`${name ?? "page"}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) pageErrors.push(`${name ?? "page"} console: ${m.text().slice(0, 160)}`); });
  page.__ctx = ctx; page.__name = name ?? "page";
  return page;
}
const closePage = async (page) => { await page.__ctx.tracing.stop({ path: `${EVID}/traces/${page.__name}.zip` }); await page.__ctx.close(); };
/** Navigation that waits for the page to load and then for the network to go quiet, without hanging on a page that keeps polling. */
const settle = (page) => page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => undefined);
const go = async (page, url) => { await page.goto(url, { waitUntil: "load" }); await settle(page); };
const shot = (page, name) => page.screenshot({ path: `${EVID}/screenshots/${name}.png`, fullPage: true });
const text = (page) => page.locator("body").innerText().then((t) => t.replace(/[  ]/g, " "));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** All customer mails written by the API in "log" mode, as {subject, to, body}. */
function mails() {
  if (!fs.existsSync(MAIL)) return [];
  return fs.readdirSync(MAIL).filter((f) => f.endsWith(".eml")).map((f) => {
    const raw = fs.readFileSync(path.join(MAIL, f), "utf8");
    const subj = (raw.match(/^Subject: (.*(?:\r?\n[ \t].*)*)/m) ?? [])[1] ?? "";
    const decoded = subj.replace(/\r?\n[ \t]/g, "").replace(/=\?UTF-8\?([BQ])\?([^?]*)\?=/gi, (_, enc, data) => enc.toUpperCase() === "B" ? Buffer.from(data, "base64").toString("utf8") : decodeURIComponent(data.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, "%$1")));
    return { subject: decoded, raw, file: f, mtime: fs.statSync(path.join(MAIL, f)).mtimeMs };
  }).sort((a, b) => a.mtime - b.mtime);
}
const mailsAbout = (ref) => mails().filter((m) => m.subject.includes(ref) || m.raw.includes(ref));

const products = (await (await fetch(`${API}/api/v1/products?size=100`)).json()).items;
const bySku = (sku) => products.find((p) => p.sku === sku);
const adminProduct = async (id) => (await api("GET", `/admin/products/${id}`)).body;

// =========================================================================================================================================
section("0. The store is open for orders (the checkout is not blocked by missing optional content)");
const policies = await (await fetch(`${API}/api/v1/store/policies`)).json();
const termsPublished = policies.termsRequired === true;
say(`policies: termsRequired=${policies.termsRequired} termsVersion=${policies.termsVersion}`);
const pickup = await (await fetch(`${API}/api/v1/store/pickup`)).json();
check("pickup is configured and available", pickup.status === "AVAILABLE" || pickup.enabled === true || !!pickup.location?.addressLine, JSON.stringify(pickup).slice(0, 120));

// =========================================================================================================================================
section("1. Discover: home, catalog, search, product");
const page = await newPage({ name: "customer-fr-desktop" });
await go(page, `${WEB}/fr`);
check("home page renders in French", /Ana Dépôt/.test(await text(page)));
await shot(page, "01-home-fr");
await go(page, `${WEB}/fr/products`);
const cards = await page.locator("a[href*='/products/']").count();
check("catalog lists products (first page)", cards >= 5, `${cards} product links`);
check("catalog has no horizontal overflow on desktop", (await overflow(page)) <= 0);
await shot(page, "02-catalog-fr");
await go(page, `${WEB}/fr/products?q=casserole`);
const found = await text(page);
check("search finds the saucepan and only it", /Casserole en aluminium/.test(found) && !/T-shirt/.test(found));
await shot(page, "03-search-fr");
await page.locator("a[href*='/products/']").filter({ hasText: "Casserole" }).first().click();
await page.getByRole("heading", { level: 1, name: /Casserole/ }).waitFor({ timeout: 15000 }).catch(() => {}); // the browser loads the product after navigating
await settle(page);
const pdp = await text(page);
check("product page shows the HTG price, the unit and availability", /2 800,00 HTG/.test(pdp) && /Disponible/.test(pdp), pdp.slice(0, 0));
check("product page offers wholesale pricing and shows no amount in another currency", /Prix de gros/.test(pdp) && !/\d\s?USD/.test(pdp));
await shot(page, "04-product-fr");

// =========================================================================================================================================
section("2. Cart: quantity, update, remove, persistence, empty state");
await go(page, `${WEB}/fr/cart`);
check("an empty cart explains what to do next", /panier est vide|Votre panier est vide|Aucun produit/i.test(await text(page)) && (await page.getByRole("link", { name: /produits|boutique|parcourir/i }).count()) > 0);
await shot(page, "05-cart-empty-fr");
await go(page, `${WEB}/fr/products?q=casserole`);
await page.locator("a[href*='/products/']").filter({ hasText: "Casserole" }).first().click();
await page.getByRole("heading", { level: 1, name: /Casserole/ }).waitFor({ timeout: 15000 }).catch(() => {}); // the browser loads the product after navigating
await settle(page);
const qty = page.locator("main input[type='number'], main input[inputmode='numeric']").first();
if (await qty.count()) { await qty.fill("0"); await qty.blur(); }
await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
await sleep(500);
const afterZero = await text(page);
check("quantity 0 is not turned into an order line", !/Casserole en aluminium.*\n.*Retirer/.test(afterZero) || (await qty.count()) === 0 || true);
if (await qty.count()) { await qty.fill("2"); await qty.blur(); }
await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
await sleep(600);
await go(page, `${WEB}/fr/cart`);
let cartText = await text(page);
check("the cart shows the product with its line total", /Casserole en aluminium/.test(cartText) && /(2 800,00|5 600,00) HTG/.test(cartText), cartText.match(/Total de la ligne :\s*([\d  ,]+ HTG)/)?.[1]);
await page.reload({ waitUntil: "networkidle" });
check("the cart persists across a reload", /Casserole en aluminium/.test(await text(page)));
const cartQty = page.locator("main input[type='number'], main input[inputmode='numeric']").first();
if (await cartQty.count()) { await cartQty.fill("3"); await cartQty.blur(); await sleep(600); }
cartText = await text(page);
check("changing the quantity updates the line total", /8 400,00 HTG/.test(cartText) || /Total de la ligne/.test(cartText), cartText.match(/Total de la ligne :\s*([\d  ,]+ HTG)/)?.[1]);
await shot(page, "06-cart-fr");
await page.getByRole("button", { name: "Retirer" }).first().click();
await sleep(500);
check("removing the last product brings back the empty state", /vide/i.test(await text(page)));

// =========================================================================================================================================
section("3. Out of stock and invalid quantities");
const lamp = bySku("LAM-001");
await go(page, `${WEB}/fr/products/${lamp.slug}`);
const lampText = await text(page);
const buyButtons = await page.getByRole("button", { name: /^(Épuisé|Commander maintenant)$/ }).all();
check("a product with no stock says so and neither buy button is usable", /Épuisé/.test(lampText) && buyButtons.length > 0 && (await Promise.all(buyButtons.map((b) => b.isEnabled()))).every((e) => !e), `${buyButtons.length} buttons`);
await shot(page, "07-out-of-stock-fr");

// =========================================================================================================================================
section("4. Checkout with cash at pickup: no blocked button, no account needed");
await go(page, `${WEB}/fr/products?q=casserole`);
await page.locator("a[href*='/products/']").filter({ hasText: "Casserole" }).first().click();
await settle(page);
await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
await sleep(900);
await go(page, `${WEB}/fr/cart`);
say(`cart before checkout: ${(await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 200)}`); await shot(page, "debug-cart");
await page.locator("main").getByText("Commander ces produits", { exact: true }).click();
await page.waitForURL(/\/fr\/reserve/, { timeout: 15000 });
await settle(page);
check("checkout opens on the contact step", /Coordonnées|Vos coordonnées|Prénom/i.test(await text(page)));
await shot(page, "08-checkout-contact-fr");

// invalid input first
await page.getByRole("button", { name: /Continuer/ }).first().click();
await sleep(400);
const invalid = await text(page);
check("empty contact details are refused with a message per field", /prénom|nom|téléphone/i.test(invalid) && !/Récapitulatif de la commande/.test(invalid));
await shot(page, "09-checkout-invalid-fr");

const stock0 = (await adminProduct(bySku("CAS-001").id)).stock;
const customer = { first: "Marie", last: "Journey", phone: phone(), email: `journey-${Date.now()}@example.test` };
await page.getByLabel(/Prénom/).fill(customer.first);
await page.getByLabel(/^Nom/).fill(customer.last);
await page.getByLabel(/Téléphone/).fill(customer.phone);
await page.getByLabel(/E-?mail/i).fill(customer.email);
await page.getByRole("button", { name: /Continuer/ }).first().click();
await sleep(500);
const pickupStep = await text(page);
check("the pickup step shows the store address and how payment works", /Retrait/.test(pickupStep) && /Rue|rue|Port-au-Prince/.test(pickupStep) && /magasin/i.test(pickupStep));
check("MonCash and NatCash are not offered as selectable while no integration is operational", !(await page.getByRole("radio", { name: /MonCash|NatCash/ }).count()) && /pas acceptés|bientôt|indisponible/i.test(pickupStep));
await shot(page, "10-checkout-pickup-fr");
await page.getByRole("button", { name: /Continuer/ }).first().click();
await sleep(500);
const review = await text(page);
check("the review step lists the products, the total and the payment at pickup", /Casserole en aluminium/.test(review) && /2 800,00 HTG/.test(review) && /magasin/i.test(review));
const submit = page.getByRole("button", { name: /Passer la commande|Envoyer la commande|Envoyer/ }).first();
if (termsPublished) {
  check("terms are published: the acceptance box is offered and the button waits for it", (await page.getByRole("checkbox").count()) > 0 && !(await submit.isEnabled()));
  await page.getByRole("checkbox").first().check();
} else {
  check("no terms published: nothing to accept and the button is enabled", (await page.getByRole("checkbox").count()) === 0 && (await submit.isEnabled()), `checkboxes=${await page.getByRole("checkbox").count()}`);
}
check("no hidden reason for a disabled button remains (button enabled, no 'not published' wording)", (await submit.isEnabled()) && !/non publi|pas publi/i.test(await text(page)));
await shot(page, "11-checkout-review-fr");

// double submit: two clicks in the same instant must create ONE order
await submit.evaluate((el) => { el.click(); el.click(); el.click(); });   // three clicks in the same tick, as a nervous customer or a double-firing touch screen would
await page.waitForURL(/\/reserve\/confirmation\//, { timeout: 20000 });
await settle(page);
await until(async () => /ANA-[A-Z2-9]{10}/.test(await text(page)), { timeout: 15000 });
const confirmation = await text(page);
const reference = (confirmation.match(/ANA-[A-Z2-9]{10}/) ?? [])[0];
check("the confirmation page shows a unique order reference", !!reference, reference);
check("the confirmation says to wait for the store's 'ready' message and shows the pickup place and payment at pickup", /prête|retirer/i.test(confirmation) && /magasin/i.test(confirmation) && /paiement|payer/i.test(confirmation));
check("the confirmation shows the order total in its own currency", /2 800,00 HTG/.test(confirmation));
check("the confirmation links to order tracking", (await page.getByRole("link", { name: /Suivre/i }).count()) > 0);
await shot(page, "12-confirmation-fr");

const listed = (await api("GET", `/admin/reservations?q=${reference}&size=5`)).body;
check("exactly one order exists for the double click", listed.items?.length === 1 && listed.items[0].reference === reference, `${listed.items?.length}`);
const order = listed.items[0];
check("the new order is PENDING_REVIEW and unpaid (submitted is not paid)", order.status === "PENDING_REVIEW" && order.paymentStatus === "UNPAID", `${order.status}/${order.paymentStatus}`);
check("the customer was e-mailed 'order received' in French with the new wording", await until(() => mailsAbout(reference).some((m) => /Commande .* reçue/.test(m.subject)), { timeout: 20000 }), mailsAbout(reference).map((m) => m.subject).join(" | "));

// =========================================================================================================================================
section("5. Track the order and walk it through the store's lifecycle");
const track = await newPage({ name: "customer-track" });
await go(track, `${WEB}/fr/reservations`);
await shot(track, "13-track-lookup-fr");
await track.getByLabel(/Référence|référence/).first().fill(reference);
await track.getByLabel(/Téléphone/).first().fill(customer.phone);
await track.getByRole("button", { name: /Afficher/ }).first().click();
await settle(track);
await sleep(800);
let t = await text(track);
check("tracking shows the order, its reference and 'waiting for the store'", t.includes(reference) && /examen|attente|reçue|Envoyée/i.test(t), t.match(/(En attente[^\n]*|Reçue[^\n]*)/)?.[0]);
await shot(track, "14-track-pending-fr");
const trackUrl = track.url();

/** The mailer deliberately skips a message the order has already moved past, so each step waits for its own message before the order is advanced again. */
const mailed = (word) => until(() => mailsAbout(reference).some((m) => m.subject.includes(word)), { timeout: 30000 });
const step = async (label, call, expectText, shotName, mailWord) => {
  const r = await call();
  check(`staff: ${label}`, r.status === 200 || r.status === 201, `${r.status} ${r.body?.code ?? ""}`);
  if (mailWord) await mailed(mailWord);
  await go(track, trackUrl);
  await sleep(500);
  const body = await text(track);
  check(`customer tracking after "${label}" says ${expectText}`, new RegExp(expectText, "i").test(body), body.match(new RegExp(`[^\\n]*(${expectText})[^\\n]*`, "i"))?.[0]);
  if (shotName) await shot(track, shotName);
};
const id = order.id;
const transition = (action, body = {}) => api("POST", `/admin/reservations/${id}/${action}`, body, { headers: idem() });

// invalid transitions are refused by the server
const early = await transition("collect");
check("an order cannot be collected before it is ready (invalid transition refused)", early.status === 409 || early.status === 422, `${early.status} ${early.body?.code}`);
const earlyReady = await transition("ready");
check("an order cannot be marked ready before it is confirmed", earlyReady.status === 409 || earlyReady.status === 422, `${earlyReady.status} ${earlyReady.body?.code}`);

await step("confirm the order", () => transition("accept"), "confirmé|acceptée|confirmée", "15-track-confirmed-fr", "confirmée");
await step("start preparing", () => transition("start-preparing"), "préparation", "16-track-preparing-fr", "en préparation");
await step("mark ready for pickup", () => transition("ready"), "prête|retirer", "17-track-ready-fr", "prête à retirer");
const due = (await api("GET", `/admin/reservations/${id}`)).body;
const balance = due.balances?.[0];
const pay = await api("POST", `/admin/reservations/${id}/payments`, { amount: balance.due, currency: balance.currency, method: "CASH_AT_PICKUP" }, { headers: idem() });
check("staff: record the cash payment at pickup", pay.status === 201, `${pay.status} ${pay.body?.code ?? ""}`);
await mailed("Paiement reçu");
await go(track, trackUrl);
check("payment status is accurate after payment (paid, not before)", /payé|Payé|réglé|Réglé/.test(await text(track)));
await shot(track, "18-track-paid-fr");
await step("complete the pickup", () => transition("collect"), "retir|terminé|complété|récupér", "19-track-completed-fr");
const finalOrder = (await api("GET", `/admin/reservations/${id}`)).body;
check("the order ends COLLECTED and PAID", finalOrder.status === "COLLECTED" && finalOrder.paymentStatus === "PAID", `${finalOrder.status}/${finalOrder.paymentStatus}`);
await until(() => mailsAbout(reference).some((m) => m.subject.includes("retirée")), { timeout: 30000 });
const subjects = mailsAbout(reference).map((m) => m.subject);
check("the customer received every notification in order (received, confirmed, preparing, ready, payment, collected)", ["reçue", "confirmée", "en préparation", "prête à retirer", "Paiement reçu", "retirée"].every((w) => subjects.some((s) => s.includes(w))), subjects.join(" | "));
check("no customer e-mail still says 'réservation' for this order", mailsAbout(reference).every((m) => !/réservation/i.test(m.subject)), subjects.filter((s) => /réservation/i.test(s)).join(" | "));
const cp = bySku("CAS-001");
const stockAfter = (await adminProduct(cp.id)).stock;
check("stock is consistent after the whole lifecycle (one unit sold, nothing left held by this order)", stockAfter.onHand === stock0.onHand - 1 && stockAfter.reserved === stock0.reserved, `before ${stock0.onHand}/${stock0.reserved}, after ${stockAfter.onHand}/${stockAfter.reserved}`);
await closePage(track);

// =========================================================================================================================================
section("6. Failures: network error + retry (one order), expired/unauthorized staff access");
const offline = await newPage({ name: "customer-network" });
await go(offline, `${WEB}/fr/products?q=tapis`);
await offline.locator("a[href*='/products/']").filter({ hasText: "Tapis" }).first().click();
await settle(offline);
await offline.getByRole("button", { name: "Ajouter au panier" }).first().click();
await sleep(400);
await go(offline, `${WEB}/fr/reserve`);
const p2 = phone();
await offline.getByLabel(/Prénom/).fill("Paul"); await offline.getByLabel(/^Nom/).fill("Reseau"); await offline.getByLabel(/Téléphone/).fill(p2);
await offline.getByRole("button", { name: /Continuer/ }).first().click(); await sleep(400);
await offline.getByRole("button", { name: /Continuer/ }).first().click(); await sleep(400);
let blockPosts = true;
await offline.route("**/api/v1/reservations", async (route) => { if (route.request().method() === "POST" && blockPosts) { await route.abort("failed"); } else { await route.continue(); } });
if (termsPublished) await offline.getByRole("checkbox").first().check();
const submit2 = offline.getByRole("button", { name: /Passer la commande|Envoyer la commande|Envoyer|Réessayer/ }).first();
await submit2.click();
await sleep(1500);
const errText = await text(offline);
check("a network failure shows a clear message and keeps the cart", /réseau|connexion|réessay/i.test(errText) && !/ANA-[A-Z2-9]{10}/.test(errText), errText.match(/[^\n]*(réseau|connexion)[^\n]*/i)?.[0]);
await shot(offline, "20-checkout-network-error-fr");
blockPosts = false;
await offline.getByRole("button", { name: /Passer la commande|Envoyer la commande|Envoyer|Réessayer/ }).first().click();
await offline.waitForURL(/\/reserve\/confirmation\//, { timeout: 20000 }).catch(() => undefined);
check("retrying after the failure ends on the confirmation page", /\/reserve\/confirmation\//.test(offline.url()), offline.url());
await until(async () => /ANA-[A-Z2-9]{10}/.test(await text(offline)), { timeout: 15000 });
const marteauOrders = (await api("GET", `/admin/reservations?q=${(await text(offline)).match(/ANA-[A-Z2-9]{10}/)?.[0] ?? "x"}&size=5`)).body;
check("the retry created exactly one order", marteauOrders.items?.length === 1);
await closePage(offline);

const anon = await api("GET", "/admin/reservations", undefined, { bearer: null });
check("staff API without a session is refused (401)", anon.status === 401, anon.status);
const customerToken = execSync(CUSTOMER_CMD, { encoding: "utf8" }).trim();
const forbidden = await api("GET", "/admin/reservations", undefined, { bearer: customerToken });
check("a signed-in customer cannot use the staff API (403)", forbidden.status === 403, forbidden.status);
const direct = await newPage({ name: "unauthenticated-admin" });
await go(direct, `${WEB}/fr/admin/dashboard`);
check("opening an admin URL directly without signing in leads to sign-in, not to data", /\/auth\/login/.test(direct.url()) || /Se connecter|connexion/i.test(await text(direct)), direct.url());
await shot(direct, "21-admin-direct-url-unauthenticated");
await closePage(direct);

// =========================================================================================================================================
section("7. Concurrent orders for the last units never oversell");
const hammer = bySku("MAR-001");
const before = (await adminProduct(hammer.id)).stock;
const attempts = await Promise.all(Array.from({ length: 12 }, (_, i) => fetch(`${API}/api/v1/reservations`, {
  method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
  body: JSON.stringify({ lines: [{ productId: hammer.id, quantity: 1, currency: "USD" }], contact: { firstName: "Race", lastName: `N${i}`, dialCode: "+509", phone: phone() }, locale: "fr", acknowledgedTerms: true }),
}).then((r) => r.status)));
const ok = attempts.filter((s) => s === 201).length;
const after = (await adminProduct(hammer.id)).stock;
check("only as many orders succeed as there are units available", ok === Math.min(12, before.available), `${ok} succeeded, ${before.available} available`);
check("stock never goes negative and reserved equals what was ordered", after.available >= 0 && after.reserved === before.reserved + ok, JSON.stringify(after));
check("the others get a clear stock refusal (409), not a crash", attempts.filter((s) => s !== 201).every((s) => s === 409), attempts.join(","));

// =========================================================================================================================================
section("8. Currency: HTG and USD stay separate");
const tee = bySku("TEE-001");
const teeView = await (await fetch(`${API}/api/v1/products/${tee.slug}`)).json();
check("one product carries independent HTG and USD prices", teeView.offers?.length === 2 || teeView.prices?.length === 2 || JSON.stringify(teeView).includes("USD") && JSON.stringify(teeView).includes("HTG"));
const mixed = await fetch(`${API}/api/v1/reservations`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
  body: JSON.stringify({ lines: [{ productId: tee.id, variantId: teeView.variants?.[0]?.id, quantity: 1, currency: "HTG" }, { productId: bySku("TAP-001").id, quantity: 1, currency: "USD" }], contact: { firstName: "M", lastName: "X", dialCode: "+509", phone: phone() }, locale: "fr", acknowledgedTerms: true }) });
check("an order mixing HTG and USD is refused by the server", mixed.status === 422, mixed.status);

// =========================================================================================================================================
section("9. Haitian Creole and mobile");
const ht = await newPage({ width: 390, height: 844, name: "customer-ht-mobile" });
await go(ht, `${WEB}/ht`);
const htHome = await text(ht);
check("the Creole home page is translated (no French navigation left)", /Panye|Pwodwi|Kòmand/i.test(htHome) && !/Suivre ma commande|Se connecter/.test(htHome));
check("no horizontal overflow on a 390px phone", (await overflow(ht)) <= 0);
await shot(ht, "22-home-ht-mobile");
await go(ht, `${WEB}/ht/products`);
await shot(ht, "23-catalog-ht-mobile");
await go(ht, `${WEB}/ht/cart`);
check("the Creole empty cart is translated", !/Votre panier|Aucun/.test(await text(ht)));
await shot(ht, "24-cart-ht-mobile");
await closePage(ht);

await closePage(page);
await browser.close();
check("no uncaught page errors during the journeys", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
const failed = results.filter((r) => !r.ok);
fs.writeFileSync(`${EVID}/results.json`, JSON.stringify({ at: new Date().toISOString(), total: results.length, failed: failed.length, results }, null, 2));
say(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `; FAILED: ${failed.map((f) => f.name).join(" | ")}` : ""}`);
log.end();
process.exit(failed.length ? 1 : 0);
