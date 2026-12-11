/**
 * Online payment (hosted Stripe Checkout) — storefront browser checks.
 *
 * LABEL: every result here is MOCKED. The API and Stripe are replaced by Playwright route handlers (`page.route`), so this proves the web side
 * (what is shown, what is requested, where the browser is sent, that success is never assumed) and NOTHING about the real backend, the real Stripe API
 * or a real Stripe payment. The "REAL-LOCAL-FAKE-STRIPE" journeys (real API + a local fake Stripe) live in `stripe-real.mjs` once that stack exists.
 *
 * Needs only a running web build (WEB_URL, default http://127.0.0.1:3105). No credentials.
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";
import { settle as settleOne, settleAll as settleEvery, until } from "../support/wait.mjs";

import { assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
assertLocalWeb();   // the web URL must be named explicitly and be local: there is no default port
const WEB = process.env.WEB_URL;
const SHOTS = process.env.SHOTS_DIR ?? "e2e/storefront/screenshots";
fs.mkdirSync(SHOTS, { recursive: true });
const REF = "ANA-K7M2QX", PHONE = "34567890";

const results = [];
const check = (name, ok, extra = "") => { results.push({ ok: !!ok, name }); console.log(`${ok ? "PASS" : "FAIL"}  [MOCKED] ${name}${extra !== "" ? `  [${String(extra).replace(/\s+/g, " ").slice(0, 160)}]` : ""}`); };
const section = (t) => console.log(`\n== ${t}`);
/** Every page this suite opens: `settleAll` waits for all of them (no fixed delay; e2e/support/wait.mjs). */
const openPages = new Set();
const settleAll = () => settleEvery([...openPages]);
const settle = (page) => settleOne(page);
const text = (page) => page.locator("body").innerText().then((t) => t.replace(/[\u00a0\u202f]/g, " "));

function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = (process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${os.homedir()}/.cache/ms-playwright`);
  return `${base}/${fs.readdirSync(base).find((d) => d.startsWith("chromium-"))}/${process.arch === "arm64" ? "chrome-linux-arm64" : "chrome-linux64"}/chrome`;
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
const fulfil = (route, status, body) => route.fulfill({ status, headers: { ...CORS, "content-type": status >= 400 ? "application/problem+json" : "application/json" }, body: JSON.stringify(body) });

const line = (currency, total) => ({ productId: "p1", variantId: null, name: "Article d'essai", sku: "X", variantLabel: null, unit: "UNIT", quantity: 1, currency, unitPrice: total, pricingKind: "RETAIL", tierMinQuantity: null, lineTotal: total });
/** One reservation = ONE currency (decided 2026-12-09; the API refuses a mixed one with `mixed_currency`). */
const TOTAL = { USD: "18.50", HTG: "1500.00" };
/** A reservation view as the API's lookup would return it (fixture, not real data): one currency, USD by default. */
const reservation = ({ status = "READY_FOR_PICKUP", currency = "USD", paid = false, method = "STRIPE_CHECKOUT", canPayOnline = status === "READY_FOR_PICKUP" && !paid } = {}) => ({
  // the order part of the contract: how it is received, how it is paid and whether the SERVER allows a card payment now
  fulfillment: { method: "PICKUP", status: status === "READY_FOR_PICKUP" ? "READY_FOR_PICKUP" : "NOT_STARTED", delivery: null }, paymentMethod: method, canPayOnline, canChangePayment: false, itemsSubtotal: [{ currency, amount: TOTAL[currency] }],
  id: "res-1", reference: REF, status, paymentStatus: paid ? "PAID" : "UNPAID", locale: "fr", createdAt: "2026-11-17T09:00:00Z", readyAt: null, expiresAt: null,
  contact: { firstName: "Test", lastName: "Client", dialCode: "+509", phone: PHONE, email: null },
  lines: [line(currency, TOTAL[currency])], totals: [{ currency, amount: TOTAL[currency] }],
  balances: [{ currency, total: TOTAL[currency], paid: paid ? TOTAL[currency] : "0.00", due: paid ? "0.00" : TOTAL[currency] }],
  pickup: null, canCancel: false, events: [{ type: "SUBMITTED", at: "2026-11-17T09:00:00Z", note: null, rejectReason: null, cancelledBy: null }],
});
const attempt = (status, over = {}) => ({ id: "att-1", currency: "USD", amount: "18.50", status, settledAt: status === "SUCCEEDED" ? "2026-11-17T10:00:00Z" : null, createdAt: "2026-11-17T09:58:00Z", ...over });
const statusBody = (att, over = {}) => { const ok = att?.status === "SUCCEEDED"; return { reservation: { reference: REF, status: "READY_FOR_PICKUP", paymentStatus: ok ? "PAID" : "UNPAID", balances: [{ currency: "USD", total: "18.50", paid: ok ? "18.50" : "0.00", due: ok ? "0.00" : "18.50" }] }, attempt: att, attempts: att ? [att] : [], ...over }; };

/** Installs the mocked API on a page. `state` is mutable so a test can change the answers between requests. */
async function mockApi(page, state) {
  state.calls = { options: 0, session: [], status: [], lookup: 0, unmocked: [] };
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined;
    if (url.pathname === "/api/v1/store/payment-options") { state.calls.options++; return fulfil(route, 200, { online: state.offered === null ? null : { provider: "STRIPE", currencies: state.offered } }); }
    if (url.pathname === "/api/v1/reservations/lookup") { state.calls.lookup++; return body?.phone === PHONE ? fulfil(route, 200, state.reservation) : fulfil(route, 404, { status: 404, code: "reservation_not_found" }); }
    if (url.pathname.endsWith("/payments/checkout-session")) { state.calls.session.push({ body, headers: req.headers() }); return state.session(route, body); }
    if (url.pathname.endsWith("/payments/status")) { state.calls.status.push(body); return state.status(route, body); }
    // The manual-payment state the tracking page also reads (MonCash/NatCash, API docs/api.md): this reservation has none, as the real API answers for it.
    if (url.pathname.endsWith("/manual-payment/status")) return fulfil(route, 200, { reference: REF, reservationStatus: state.reservation.status ?? null, payment: null });
    if (url.pathname === "/api/v1/categories") return fulfil(route, 200, []);
    if (url.pathname === "/api/v1/store/pickup") return fulfil(route, 200, { status: "available", unavailableMessage: null, location: { storeName: "Magasin test", addressLine: "1 rue Test", city: "Ville", region: "Ouest", country: "HT", phone: "+509 0000 0000", additionalLocationInfo: { fr: "", ht: "" }, schedule: [] }, instructions: { general: { fr: "", ht: "" } } });
    state.calls.unmocked.push(`${req.method()} ${url.pathname}`);
    return fulfil(route, 404, { status: 404, code: "not_found" });
  });
  // The hosted Stripe page is replaced too: nothing leaves this machine.
  await page.route("https://checkout.stripe.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html><title>MOCK Stripe Checkout</title><body>MOCK Stripe-hosted Checkout</body></html>" }));
  await page.route("https://evil.example/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>EVIL</body></html>" }));
}

const newState = (over = {}) => ({ offered: ["USD"], reservation: reservation(), session: (route) => fulfil(route, 201, { attemptId: "att-1", checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_mock", currency: "USD", amount: "18.50", expiresAt: "2026-11-17T10:30:00Z", reused: false }), status: (route) => fulfil(route, 200, statusBody(attempt("PENDING"))), ...over });

async function newPage(browser, { width = 1280, height = 900, locale = "fr", withAccess = true } = {}) {
  const ctx = await browser.newContext({ locale: "fr-FR", viewport: { width, height } });
  if (withAccess) await ctx.addInitScript(([ref, phone]) => { try { sessionStorage.setItem("ana.guest-access.v1", JSON.stringify({ [ref]: phone })); } catch { /* none */ } }, [REF, PHONE]);
  const page = await ctx.newPage();
  openPages.add(page);
  // A controllable clock: "no more polling after a final answer" and "a gentle schedule" are checked by advancing the page's timers, not by waiting in real time.
  await page.clock.install();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|CORS|net::/.test(m.text())) errors.push(`console ${m.text().slice(0, 140)}`); });
  page.errors = errors;
  return { ctx, page, locale };
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const noCardFields = (page) => page.evaluate(() => !document.querySelector("iframe, input[autocomplete^='cc-'], input[name*='card' i], input[placeholder*='carte' i], input[placeholder*='CVC' i]"));

const browser = await chromium.launch({ executablePath: chromiumPath(), args: ["--no-sandbox"] });
const consoleErrors = [];
try {
  // ------------------------------------------------------------------------------------------------------------------------------------------
  section("A. USD reservation ready, USD offered (390px and 1280px)");
  for (const width of [390, 1280]) {
    const { page, ctx } = await newPage(browser, { width });
    const st = newState(); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByTestId("online-pay").waitFor();
    const t = await text(page);
    // Changed expectation (online store, owner 2026-12-10): the page states the method chosen for the order instead of presenting "pay at pickup" first.
    check(`${width}px: the page says the order is to be paid by card and that nothing is confirmed yet`, /18,50 USD à payer par carte\. Aucun paiement n'est encore confirmé/.test(t));
    check(`${width}px: "Paiement sécurisé par Stripe" is shown`, /Paiement sécurisé par Stripe/.test(t));
    check(`${width}px: exactly one online button, in the offered currency, with the server's amount`, (await page.getByRole("button", { name: /Payer en ligne —/ }).count()) === 1 && /Payer en ligne — 18,50 USD/.test(t));
    check(`${width}px: a USD reservation: the payment block shows no HTG figure and no conversion wording`, !/HTG/.test(await page.getByTestId("online-pay").innerText()) && !/convers|taux de change/i.test(t));
    check(`${width}px: no checkout session was created just by opening the page`, st.calls.session.length === 0);
    check(`${width}px: no card fields, iframes or Stripe script on the page`, await noCardFields(page));
    check(`${width}px: no horizontal overflow`, (await overflow(page)) <= 0, await overflow(page));
    await page.getByTestId("online-pay").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/stripe-track-${width}.png`, fullPage: false });
    await ctx.close();
  }

  // ------------------------------------------------------------------------------------------------------------------------------------------
  section("B. Clicking the button: request shape and redirect");
  {
    const { page, ctx } = await newPage(browser, { width: 390 });
    const st = newState(); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByRole("button", { name: /Payer en ligne —/ }).waitFor();
    await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: 15000 }), page.getByRole("button", { name: /Payer en ligne —/ }).click()]);
    const call = st.calls.session[0];
    check("one session request, with currency and the guest phone only (no amount, no total, no token)", st.calls.session.length === 1 && JSON.stringify(Object.keys(call.body).sort()) === JSON.stringify(["currency", "phone"]) && call.body.currency === "USD", JSON.stringify(call.body));
    check("an Idempotency-Key header was sent", !!call.headers["idempotency-key"] && call.headers["idempotency-key"].length >= 16);
    check("no Authorization header on a guest request", !call.headers["authorization"]);
    check("the browser was redirected to the Stripe-hosted URL returned by the backend", /checkout\.stripe\.com\/c\/pay\/cs_test_mock/.test(page.url()) && /MOCK Stripe/.test(await text(page)));
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser);
    const st = newState({ session: (route) => fulfil(route, 201, { attemptId: "x", checkoutUrl: "https://evil.example/pay", currency: "USD", amount: "18.50", expiresAt: "x", reused: false }) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByRole("button", { name: /Payer en ligne —/ }).click();
    await page.getByText(/adresse de paiement reçue n'est pas valide/).waitFor();
    check("a checkout URL that is not Stripe's https host is refused: no navigation, clear message", page.url().startsWith(WEB) && !/EVIL/.test(await text(page)));
    check("the button is usable again after a refused redirect", await page.getByRole("button", { name: /Payer en ligne —/ }).isEnabled());
    await ctx.close();
  }
  for (const [code, status, expected] of [["currency_not_available_online", 422, /pas proposé dans cette devise/], ["payment_provider_error", 502, /service de paiement ne répond pas/], ["amount_below_minimum", 422, /inférieur au minimum/], ["rate_limited", 429, /Trop de demandes/]]) {
    const { page, ctx } = await newPage(browser);
    const st = newState({ session: (route) => fulfil(route, status, { status, code }) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByRole("button", { name: /Payer en ligne —/ }).click();
    await page.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor();
    const alerts = (await page.getByRole("alert").allInnerTexts()).join(" | ");
    check(`error ${code} (${status}) is translated and the reservation stays`, expected.test(await text(page)) && /à payer par carte/.test(await text(page)) && (await text(page)).includes(REF), expected.test(await text(page)) ? "" : `${alerts} | unmocked: ${st.calls.unmocked.join(", ")} | lookups: ${st.calls.lookup}`);
    await ctx.close();
  }
  {
    // An uncertain outcome (no answer): the retry of the SAME request must reuse the SAME key; a definite answer ends the attempt.
    const { page, ctx } = await newPage(browser);
    let n = 0;
    const st = newState({ session: (route) => (++n === 1 ? route.abort("failed") : fulfil(route, 201, { attemptId: "att-1", checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_mock", currency: "USD", amount: "18.50", expiresAt: "x", reused: true })) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByRole("button", { name: /Payer en ligne —/ }).click();
    await page.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor();
    await Promise.all([page.waitForURL(/checkout\.stripe\.com/), page.getByRole("button", { name: /Payer en ligne —/ }).click()]);
    check("after a lost answer, the retry reuses the same Idempotency-Key (cannot create a second session)", st.calls.session.length === 2 && st.calls.session[0].headers["idempotency-key"] === st.calls.session[1].headers["idempotency-key"]);
    await ctx.close();
  }

  // ------------------------------------------------------------------------------------------------------------------------------------------
  section("C. HTG reservation, disabled Stripe, not-ready reservation");
  {
    const { page, ctx } = await newPage(browser);
    const st = newState({ reservation: reservation({ currency: "HTG" }) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByText(REF).first().waitFor(); await settleAll();
    const t = await text(page);
    check("HTG reservation, online offered for USD only: no button, the HTG amount stays due, nothing in USD, no conversion", (await page.getByRole("button", { name: /Payer en ligne —/ }).count()) === 0 && /1\s?500,00 HTG/.test(t) && !/\d\s*USD/.test(t) && !/convers|taux de change/i.test(t));
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser);
    const st = newState({ offered: ["HTG", "USD"], reservation: reservation({ currency: "HTG" }) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByTestId("online-pay").waitFor();
    const buttons = (await page.getByRole("button", { name: /Payer en ligne —/ }).allInnerTexts()).map((b) => b.replace(/[\u00a0\u202f]/g, " "));
    check("both currencies offered, HTG reservation: exactly one button, in the reservation's own currency", buttons.length === 1 && /1\s?500,00 HTG/.test(buttons[0]), buttons.join(" | "));
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser);
    const st = newState({ offered: null, reservation: reservation({ method: "CASH_AT_PICKUP", canPayOnline: false }) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByText(REF).first().waitFor(); await settleAll();
    check("Stripe disabled (payment-options: online null): no online option at all, pay-at-store text remains", (await page.getByTestId("online-pay").count()) === 0 && /à payer au magasin lors du retrait/i.test(await text(page)));
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser);
    const st = newState({ offered: [] }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByText(REF).first().waitFor(); await settleAll();
    check("no currency eligible (empty list): no online option", (await page.getByTestId("online-pay").count()) === 0);
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser);
    const st = newState({ reservation: reservation({ status: "CONFIRMED" }) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByText(REF).first().waitFor(); await settleAll();
    check("the server does not allow a card payment yet (canPayOnline false): no button, whatever the status", (await page.getByRole("button", { name: /Payer en ligne —/ }).count()) === 0);
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser);
    const st = newState({ reservation: reservation({ status: "CONFIRMED", canPayOnline: true }) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByTestId("online-pay").waitFor();
    check("a card order the server allows to be paid is payable before it is ready", (await page.getByRole("button", { name: /Payer en ligne —/ }).count()) === 1);
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser);
    const st = newState({ reservation: reservation({ paid: true }) }); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}`); await page.getByText(REF).first().waitFor(); await settleAll();
    check("fully paid reservation: no payment prompt", (await page.getByTestId("online-pay").count()) === 0);
    await ctx.close();
  }

  // ------------------------------------------------------------------------------------------------------------------------------------------
  section("D. Return page: success is never assumed (polling schedule is real, so this takes ~15 s)");
  for (const width of [390, 1280]) {
    const { page, ctx } = await newPage(browser, { width });
    let n = 0;
    const st = newState({ status: (route) => { n++; return fulfil(route, 200, statusBody(attempt(n === 1 ? "PENDING" : n === 2 ? "PROCESSING" : "SUCCEEDED"))); } }); await mockApi(page, st);
    await page.goto(`${WEB}/payment/return?reference=${REF}&attempt=att-1`);
    await page.getByRole("heading", { name: "Vérification du paiement en cours" }).waitFor();
    const early = await text(page);
    check(`${width}px: while PENDING the page says it is checking, and does NOT say confirmed`, /Vérification du paiement en cours/.test(early) && !/Paiement confirmé/.test(early));
    await page.screenshot({ path: `${SHOTS}/stripe-return-pending-${width}.png` });
    await page.getByRole("heading", { name: "Paiement en cours de traitement" }).waitFor({ timeout: 8000 });
    check(`${width}px: PROCESSING is shown as not yet confirmed`, !/Paiement confirmé/.test(await text(page)));
    await page.getByRole("heading", { name: "Paiement confirmé" }).waitFor({ timeout: 14000 });
    const done = await text(page);
    check(`${width}px: confirmed only after the backend answered SUCCEEDED, with the settled amount in its own currency`, /Nous avons bien reçu 18,50 USD/.test(done));
    check(`${width}px: the backend says the single-currency reservation is settled: shown fully paid, nothing left to pay`, /entièrement payée/.test(done) && !/Chaque devise reste séparée/.test(done));
    check(`${width}px: status requests carried the guest phone in the body, not in the URL`, st.calls.status.length >= 3 && st.calls.status.every((b) => b.phone === PHONE && b.attemptId === "att-1") && !page.url().includes(PHONE));
    const calls = st.calls.status.length; await page.clock.runFor(5000); await settle(page);
    check(`${width}px: polling stopped after a final answer`, st.calls.status.length === calls, `${calls} -> ${st.calls.status.length}`);
    check(`${width}px: no overflow, no card fields`, (await overflow(page)) <= 0 && (await noCardFields(page)));
    await page.screenshot({ path: `${SHOTS}/stripe-return-success-${width}.png`, fullPage: true });
    check(`${width}px: no unexpected page errors`, page.errors.length === 0, page.errors.join(" | "));
    await ctx.close();
  }
  for (const [status, heading, re] of [["FAILED", "Le paiement a échoué", /Aucun montant n'a été enregistré.*conservée/s], ["EXPIRED", "La page de paiement a expiré", /Aucun montant n'a été enregistré/]]) {
    const { page, ctx } = await newPage(browser, { width: 390 });
    const st = newState({ status: (route) => fulfil(route, 200, statusBody(attempt(status))) }); await mockApi(page, st);
    await page.goto(`${WEB}/payment/return?reference=${REF}&attempt=att-1`);
    await page.getByRole("heading", { name: heading }).waitFor();
    const t = await text(page);
    check(`${status}: shown as not paid, reservation kept, balances untouched, no confirmation wording`, re.test(t) && !/Paiement confirmé/.test(t) && /Reste à payer/.test(t));
    const calls = st.calls.status.length; await page.clock.runFor(3500); await settle(page);
    check(`${status}: terminal, so polling stops`, st.calls.status.length === calls);
    if (status === "FAILED") await page.screenshot({ path: `${SHOTS}/stripe-return-failed-390.png`, fullPage: true });
    await ctx.close();
  }
  {
    // Still undecided: the page re-asks on the gentle schedule (POLL_DELAYS_MS: 2 s, 4 s, 8 s, then 15 s) and offers a manual "check again".
    // The hook arms the next poll only AFTER the previous answer arrived (never two requests at once). One big clock jump therefore raced the asynchronous
    // answers and counted 2-3 polls depending on machine load (investigated 2026-12-09: docs/testing/troubleshooting.md). So the schedule is walked one step
    // at a time on a PAUSED page clock, each answer awaited before the clock moves, and each step is exact: nothing 1 ms before the delay, one request at it.
    // Every answer takes 400 ms of real time, like a slow network, so the check also holds when answers are slow.
    const { page, ctx } = await newPage(browser, { width: 390 });
    const answered = { n: 0 };
    const st = newState({ status: async (route) => { await new Promise((r) => setTimeout(r, 400)); await fulfil(route, 200, statusBody(attempt("PENDING"))); answered.n++; } });
    await mockApi(page, st);
    await page.goto(`${WEB}/payment/return?reference=${REF}&attempt=att-1`);
    const again = page.getByRole("button", { name: "Vérifier à nouveau" });
    await again.waitFor();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1)); // page timers now move ONLY when this test moves them (no drift from real time)
    // the answer was rendered (button no longer busy) and React's passive effects ran (they are flushed through MessageChannel tasks queued before these two)
    const armed = async (count) => {
      await until(() => answered.n >= count, { timeout: 10000 });
      await until(async () => !(await again.getAttribute("aria-busy")), { timeout: 10000 });
      for (let i = 0; i < 2; i++) await page.evaluate(() => new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = () => res(); c.port2.postMessage(0); }));
    };
    // The first timer was armed by the page load BEFORE the pause (real time already ran part of it), so the schedule is restarted on the paused clock:
    // "Vérifier à nouveau" asks once and starts again from the first delay (checkAgain resets the schedule).
    await armed(st.calls.status.length);
    const n0 = st.calls.status.length;
    await again.click();
    check("the manual button asks again", !!(await until(() => st.calls.status.length === n0 + 1, { timeout: 10000 })));
    const steps = [];
    for (const delay of [2000, 4000, 8000, 15000]) {
      const before = st.calls.status.length;
      await armed(before);
      await page.clock.runFor(delay - 1);
      const early = await until(() => st.calls.status.length !== before, { timeout: 700 });
      await page.clock.runFor(1);
      const fired = await until(() => st.calls.status.length === before + 1, { timeout: 10000 });
      steps.push(`${delay / 1000}s:${early ? "EARLY" : fired ? "ok" : "missing"}`);
    }
    const n = st.calls.status.length - n0 - 1;
    check("pending for a while: a gentle schedule, exactly one request after 2 s, 4 s, 8 s and 15 s, never earlier (not aggressive polling)", n === 4 && steps.every((x) => x.endsWith(":ok")), `${steps.join(" ")}; ${n} scheduled requests`);
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser, { width: 390 });
    const st = newState({ status: (route) => fulfil(route, 200, statusBody(attempt("SUCCEEDED"))) }); await mockApi(page, st);
    await page.goto(`${WEB}/payment/return?reference=${REF}`);
    const t0 = await text(page); void t0;
    await page.getByRole("heading", { name: "Paiement confirmé" }).waitFor();
    check("return URL without an attempt id still asks the backend (and uses its attempt)", st.calls.status.length >= 1 && st.calls.status[0].attemptId === undefined);
    await ctx.close();
  }

  // ------------------------------------------------------------------------------------------------------------------------------------------
  section("E. Return page opened without access (another tab/browser)");
  {
    const { page, ctx } = await newPage(browser, { width: 390, withAccess: false });
    const st = newState({ status: (route, body) => (body?.phone === PHONE ? fulfil(route, 200, statusBody(attempt("SUCCEEDED"))) : fulfil(route, 404, { status: 404, code: "reservation_not_found" })) }); await mockApi(page, st);
    await page.goto(`${WEB}/payment/return?reference=${REF}&attempt=att-1`);
    await page.getByRole("heading", { name: "Confirmez votre numéro de téléphone" }).waitFor();
    check("no phone known: asks for it, makes no status request yet", st.calls.status.length === 0);
    await page.getByLabel(/Téléphone/i).fill("0000"); await page.getByRole("button", { name: "Afficher l'état du paiement" }).click();
    await page.getByText(/Nous n'avons trouvé aucune commande/).waitFor();
    check("wrong phone: the same generic 'not found' message", true);
    await page.getByLabel(/Téléphone/i).fill(PHONE); await page.getByRole("button", { name: "Afficher l'état du paiement" }).click();
    await page.getByRole("heading", { name: "Paiement confirmé" }).waitFor();
    check("right phone: the verified state is shown", true);
    await page.screenshot({ path: `${SHOTS}/stripe-return-phone-390.png`, fullPage: true });
    await ctx.close();
  }
  {
    const { page, ctx } = await newPage(browser, { width: 390 });
    const st = newState(); await mockApi(page, st);
    await page.goto(`${WEB}/payment/return?reference=../../etc/passwd`);
    await page.getByText(/Référence de commande introuvable/).waitFor();
    check("a malformed reference is refused locally: no status request is sent", st.calls.status.length === 0);
    await ctx.close();
  }

  // ------------------------------------------------------------------------------------------------------------------------------------------
  section("F. Cancelled Checkout");
  for (const width of [390, 1280]) {
    const { page, ctx } = await newPage(browser, { width });
    const st = newState(); await mockApi(page, st);
    await page.goto(`${WEB}/payment/cancelled?reference=${REF}`);
    await page.getByRole("heading", { name: "Paiement non terminé" }).waitFor();
    const t = await page.locator("main").innerText().then((x) => x.replace(/[\u00a0\u202f]/g, " "));
    // Changed expectation (online store): the page offers a retry or another method on the same order, instead of "pay at the store".
    check(`${width}px: "Paiement non terminé", the order is registered and unpaid, retry or another method without ordering again`, /Votre commande est enregistrée, mais elle n'est pas payée/.test(t) && /réessayez le paiement ou choisissez un autre moyen/.test(t) && /Inutile de commander à nouveau/.test(t));
    const claim = t.match(/annulée|remboursé|remboursement|confirmé/i);
    check(`${width}px: never claims cancellation, success or a refund`, !claim, claim?.[0]);
    check(`${width}px: no payment request was made by the cancelled page`, st.calls.status.length === 0 && st.calls.session.length === 0);
    await page.getByRole("link", { name: "Revenir à ma commande" }).click();
    await page.waitForURL(new RegExp(`/reservations/${REF}`));
    check(`${width}px: the way back leads to the reservation`, true);
    if (width === 390) { await page.goBack(); await page.screenshot({ path: `${SHOTS}/stripe-cancelled-390.png`, fullPage: true }); }
    await ctx.close();
  }

  // ------------------------------------------------------------------------------------------------------------------------------------------
  section("G. Haitian Creole");
  {
    const { page, ctx } = await newPage(browser, { width: 390 });
    const st = newState(); await mockApi(page, st);
    await page.goto(`${WEB}/reservations/${REF}?lang=ht`); await page.getByTestId("online-pay").waitFor();
    const t = await text(page);
    // Changed expectation: the two headings of the former two-way panel no longer exist; the button and the security line (owner-supplied) remain.
    check("ht: the owner-supplied labels are shown", /pou peye ak kat/.test(t) && /Peye sou entènèt/.test(t) && /Peman an sekirite ak Stripe/.test(t));
    check("ht: no French leaked into the payment block", !/Payer au retrait|Paiement sécurisé/.test(t));
    await page.screenshot({ path: `${SHOTS}/stripe-track-ht-390.png` });
    await page.goto(`${WEB}/payment/cancelled?reference=${REF}`);
    await page.getByRole("heading", { name: "Peman an pa fini" }).waitFor();
    check("ht: cancelled page uses the supplied strings", /Kòmand ou anrejistre, men li poko peye/.test(await text(page)));
    st.status = (route) => fulfil(route, 200, statusBody(attempt("PENDING")));
    await page.goto(`${WEB}/payment/return?reference=${REF}&attempt=att-1`);
    await page.getByRole("heading", { name: "N ap verifye peman an" }).waitFor();
    check("ht: checking state uses the supplied string", true);
    st.status = (route) => fulfil(route, 200, statusBody(attempt("SUCCEEDED")));
    await page.getByRole("button", { name: "Verifye ankò" }).click();
    await page.getByRole("heading", { name: "Peman an konfime" }).waitFor();
    check("ht: confirmed state uses the supplied string", true);
    await ctx.close();
  }
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed  (ALL MOCKED: no real API, no Stripe)`);
if (consoleErrors.length) console.log(consoleErrors.join("\n"));
process.exit(failed.length ? 1 : 0);
