/**
 * MonCash / NatCash against the real local API, the hosted test project's staff identity, and Chromium.
 * Payment configuration is the store's own settings API (never a stub). Receipts are a solid test image, not a real payment receipt.
 * The suite restores the payment-method settings it found on entry.
 *
 * Run: npm run e2e:manual-payments (same stack as e2e/storefront/README.md).
 * A private receipts bucket (R2_RECEIPTS_BUCKET_NAME, different from the public image bucket) is required for every journey that enables a method.
 */
import crypto from "node:crypto";
import os from "node:os";
import { admin, blocked, blockedJourney, bodyText, check, env, key, launch, launchWithPdfViewer, makePng, newPage, results, section, settle, shot, sleep, uniqPhone, until } from "./lib.mjs";

const browser = await launch();
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script`, false, `${String(e.message).split("\n")[0]} @ ${(String(e.stack).match(/manual-payments\.mjs:(\d+)/) ?? [])[1] ?? "?"}`); } };
const PHONE = { MONCASH: "+50937120001", NATCASH: "+50944120001" };
const SHOWN = { MONCASH: "+509 3712 0001", NATCASH: "+509 4412 0001" };
const person = (tag) => ({ first: "Client", last: `Essai ${tag}`, phone: uniqPhone(), email: `${tag}-${Date.now()}@example.test` });

const settings = async () => (await admin("GET", "/admin/settings/payment-methods")).body;
const versionOf = async (method) => (await settings()).methods.find((m) => m.method === method).version;
async function saveMethod(method, phone, enabled) {
  return admin("PUT", `/admin/settings/payment-methods/${method}`, { phone: phone ?? "", enabled, version: await versionOf(method) });
}
async function offer(method) {
  const saved = await saveMethod(method, PHONE[method], true);
  check(`${method} can be offered`, saved.status === 200 && saved.body.available === true, `${saved.status} ${saved.body?.code ?? ""}`);
  return saved;
}
async function hide(method) {
  const current = (await settings()).methods.find((m) => m.method === method);
  if (!current.phone && !current.enabled) return;
  await admin("DELETE", `/admin/settings/payment-methods/${method}?version=${current.version}`);
}
const options = async () => (await fetch(`${env.API}/api/v1/store/payment-options`)).json();
const listed = async () => (await options()).manualMethods ?? [];

async function reservationOf(reference) {
  const row = (await admin("GET", `/admin/reservations?q=${encodeURIComponent(reference)}`)).body.items.find((x) => x.reference === reference);
  return (await admin("GET", `/admin/reservations/${row.id}`)).body;
}
async function manualOf(reference) {
  const page = await admin("GET", `/admin/manual-payments?q=${encodeURIComponent(reference)}&size=10`);
  return (page.body.items ?? []).find((x) => x.reference === reference) ?? null;
}
async function customerStatus(reference, phone) {
  const r = await fetch(`${env.API}/api/v1/reservations/${encodeURIComponent(reference)}/manual-payment/status`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ phone }) });
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: r.status, body };
}
const post = async (path, body, headers = {}) => {
  const r = await fetch(`${env.API}/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: JSON.stringify(body) });
  const text = await r.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
  return { status: r.status, body: parsed };
};
/** An image on the page that really loaded (not only an element with a broken source). */
const imageLoaded = (page, alt) => until(() => page.evaluate((a) => [...document.images].some((i) => i.alt === a && i.complete && i.naturalWidth > 0), alt), { timeout: 10000 });
async function notification(reservationId, type) {
  return until(async () => {
    const page = await admin("GET", `/admin/notifications?reservationId=${reservationId}&type=${type}&size=5`);
    return (page.body?.items ?? [])[0] ?? null;
  }, { timeout: 15000, interval: 400 });
}
async function alertOf(reference, type) {
  return until(async () => {
    const page = await admin("GET", "/admin/alerts?onlyOpen=false&size=100");
    return (page.body?.items ?? []).find((a) => a.reference === reference && a.type === type) ?? null;
  }, { timeout: 10000, interval: 400 });
}

async function staffSession() {
  const { ctx, page } = await newPage(browser);
  await page.goto(`${env.WEB}/fr/auth/login?next=${encodeURIComponent("/admin/settings")}`);
  await settle(page);
  await page.getByLabel("E-mail").fill(env.STAFF_EMAIL);
  await page.getByLabel("Mot de passe", { exact: true }).fill(env.STAFF_PASSWORD);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.waitForURL(/\/fr\/admin/, { timeout: 20000 });
  await settle(page, 1200);
  return { ctx, page };
}

async function reserveInBrowser(page, who, method) {
  await page.goto(`${env.WEB}/fr`); // storage belongs to an origin: a new page has none yet
  await page.evaluate(() => localStorage.removeItem("ana.cart.v4"));
  await page.goto(`${env.WEB}/fr/products/tapis-de-sol`);
  await settle(page);
  await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await sleep(300);
  await page.goto(`${env.WEB}/fr/reserve`);
  await settle(page, 1000);
  await page.getByLabel("Prénom").fill(who.first);
  await page.getByLabel("Nom", { exact: true }).fill(who.last);
  await page.getByLabel("Téléphone").fill(who.phone);
  await page.getByLabel("E-mail").fill(who.email);
  await page.getByRole("button", { name: "Continuer vers le retrait" }).click();
  await page.getByRole("button", { name: "Continuer vers la vérification" }).waitFor();
  return who;
}

async function sendReservation(page) {
  await page.getByRole("button", { name: "Continuer vers la vérification" }).click();
  await page.getByRole("checkbox", { name: /J'ai lu et je comprends/ }).check();
  await page.getByRole("button", { name: "Passer la commande" }).click();
  await page.waitForURL(/\/reserve\/confirmation\/ANA-/, { timeout: 20000 });
  await settle(page, 1200);
  return ((await bodyText(page)).match(/ANA-[A-Z0-9]{6,12}/) ?? [])[0];
}

// every file gets its own colour: the store refuses the same bytes twice for one payment, and a corrected receipt is another file
const png = async (name) => makePng(`${os.tmpdir()}/ana-e2e-${name}-${crypto.randomUUID()}.png`, [...crypto.randomBytes(3)], 48);

const opening = await settings();
const storageReady = opening?.receiptStorageConfigured === true;
const original = opening?.methods ?? [];

try {
  await run("settings-page", async () => {
    section("Store settings hold MonCash and NatCash; the sidebar does not");
    const { page, ctx } = await staffSession();
    const nav = (await page.locator("nav").innerText()).replace(/\s+/g, " ");
    const body = await bodyText(page);
    check("sidebar has no dedicated phone-number entry", !/Numéros MonCash|Nimewo MonCash/.test(nav), nav.slice(0, 240));
    check("store settings shows Modes de paiement with both methods", /Modes de paiement/.test(body) && /MonCash/.test(body) && /NatCash/.test(body));
    await shot(page, "manual-01-settings-fr-1280");
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page, 400);
    await shot(page, "manual-02-settings-fr-390");
    await page.goto(`${env.WEB}/ht/admin/settings`);
    await settle(page, 1200);
    check("Haitian Creole settings say Mòd peman", /Mòd peman/.test(await bodyText(page)));
    await shot(page, "manual-03-settings-ht-390");
    await ctx.close();
  });

  await run("reservation-only", async () => {
    section("1. Neither method configured: reservation only, no payment choice");
    await hide("MONCASH");
    await hide("NATCASH");
    check("payment options list no manual method", (await listed()).length === 0, JSON.stringify(await listed()));
    const { page, ctx } = await newPage(browser);
    const who = person("later");
    await reserveInBrowser(page, who, null);
    const choice = await page.getByRole("group", { name: "Comment souhaitez-vous payer ?" }).count();
    check("checkout does not ask for a payment method", choice === 0);
    const reference = await sendReservation(page);
    check("reservation-only confirmation keeps pay-at-pickup and has no MonCash instructions", !!reference && !!(await until(async () => { const text = await bodyText(page); return /Espèces au retrait/.test(text) && !/Comment payer/.test(text); }, { timeout: 10000 })), reference);
    await shot(page, "manual-04-reservation-only");
    const status = await customerStatus(reference, who.phone);
    check("the server reports no manual payment", status.status === 200 && status.body.payment === null);
    const unavailable = await fetch(`${env.API}/api/v1/reservations`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ paymentMethod: "MONCASH", lines: [{ productId: (await (await fetch(`${env.API}/api/v1/products/tapis-de-sol`)).json()).id, quantity: 1, currency: "HTG" }], contact: { firstName: "Refus", lastName: "Methode", dialCode: "+509", phone: uniqPhone(), email: "refus@example.test" }, locale: "fr", acknowledgedTerms: true }) });
    check("the server refuses MonCash when it is not offered", unavailable.status === 422, String(unavailable.status));
    await ctx.close();
  });

  if (!storageReady) {
    blockedJourney("MonCash, NatCash, receipt, review and notification journeys", "R2_RECEIPTS_BUCKET_NAME (private bucket, different from R2_BUCKET_NAME) and R2 credentials");
  } else {
    await run("moncash", async () => {
      section("2. MonCash: reserve, external instructions, receipt, admin confirmation");
      await hide("NATCASH");
      await offer("MONCASH");
      check("only MonCash is listed", JSON.stringify(await listed()) === JSON.stringify(["MONCASH"]), JSON.stringify(await listed()));
      const { page, ctx } = await newPage(browser);
      const who = person("moncash");
      await reserveInBrowser(page, who);
      check("MonCash is offered and NatCash is not", (await page.getByRole("radio", { name: /MonCash/ }).count()) === 1 && (await page.getByRole("radio", { name: /NatCash/ }).count()) === 0);
      await page.getByRole("radio", { name: /MonCash/ }).check();
      await shot(page, "manual-05-choice-moncash");
      const reference = await sendReservation(page);
      check("instructions show the reference, MonCash, the snapshotted number and that a receipt is not a confirmation", !!(await until(async () => { const text = await bodyText(page); return text.includes(reference) && text.includes(SHOWN.MONCASH) && /Comment payer/.test(text) && /n'est pas encore confirmé/.test(text) && !/Espèces au retrait/.test(text); }, { timeout: 10000 })));
      await shot(page, "manual-06-instructions-moncash");
      const reserved = await reservationOf(reference);
      const instructions = await notification(reserved.id, "MANUAL_PAYMENT_INSTRUCTIONS");
      const newReservation = await alertOf(reference, "PAYMENT_REQUIRED");
      check("instructions e-mail and staff payment alert exist", !!instructions && (instructions.status === "CAPTURED" || instructions.status === "SENT" || instructions.status === "PENDING") && !!newReservation, instructions?.status);
      await page.getByLabel("Envoyer le reçu").setInputFiles(await png("moncash"));
      await page.getByRole("button", { name: "Envoyer le reçu pour vérification" }).click();
      check("the customer is told the receipt is waiting and the payment is not confirmed", !!(await until(async () => /Reçu envoyé/.test(await bodyText(page)) && /en attente de vérification/.test(await bodyText(page)), { timeout: 15000 })));
      await shot(page, "manual-07-receipt-submitted");
      const submitted = await notification(reserved.id, "MANUAL_PAYMENT_RECEIPT_SUBMITTED");
      check("receipt e-mail was queued from the server", !!submitted, submitted?.status);
      await page.getByRole("button", { name: "Voir le reçu envoyé" }).click();
      check("the customer sees their own receipt through a short-lived link into private storage", !!(await imageLoaded(page, "Aperçu du reçu sélectionné")));
      await ctx.close();

      const payment = await manualOf(reference);
      const { page: adminPage, ctx: adminCtx } = await staffSession();
      await adminPage.goto(`${env.WEB}/fr/admin/manual-payments?q=${encodeURIComponent(reference)}`);
      await settle(adminPage, 1200);
      check("the review queue finds the MonCash payment", (await bodyText(adminPage)).includes(reference));
      await shot(adminPage, "manual-08-queue");
      await adminPage.getByRole("link", { name: reference }).click();
      await settle(adminPage, 1000);
      check("the review shows the snapshotted number and the amount is not an editable field", (await bodyText(adminPage)).includes(SHOWN.MONCASH) && (await adminPage.locator("input[type=number], input[name=amount]").count()) === 0);
      await adminPage.getByRole("button", { name: "Ouvrir le reçu" }).click();
      check("staff open the receipt: it loads from private storage", !!(await imageLoaded(adminPage, "Reçu")));
      await shot(adminPage, "manual-09-review");
      await adminPage.getByRole("button", { name: "Prendre en vérification" }).click();
      await until(async () => /En cours de vérification/.test(await bodyText(adminPage)), { timeout: 10000 });
      const reviewMail = await notification(reserved.id, "MANUAL_PAYMENT_UNDER_REVIEW");
      check("under-review e-mail was queued", !!reviewMail);
      await adminPage.getByRole("checkbox", { name: /J'ai vérifié que le reçu/ }).check();
      await adminPage.getByRole("button", { name: "Confirmer le paiement" }).click();
      check("admin confirmation is visible and the customer cannot confirm it", !!(await until(async () => /Confirmé/.test(await bodyText(adminPage)), { timeout: 15000 })));
      await shot(adminPage, "manual-10-confirmed");
      const anon = await fetch(`${env.API}/api/v1/admin/manual-payments/${payment.id}/confirm`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ amount: "1.00", currency: "HTG" }) });
      check("anonymous caller cannot confirm a payment", anon.status === 401, String(anon.status));
      const paid = await notification(reserved.id, "PAYMENT_RECEIVED");
      check("confirmation queues the payment-received message and does not claim a failed send", !!paid && paid.status !== "FAILED", paid?.status);
      await adminCtx.close();
    });

    await run("natcash-and-both", async () => {
      section("3 and 4. NatCash alone, then both methods");
      await hide("MONCASH");
      await offer("NATCASH");
      check("only NatCash is listed", JSON.stringify(await listed()) === JSON.stringify(["NATCASH"]));
      const { page, ctx } = await newPage(browser);
      const who = person("natcash");
      await reserveInBrowser(page, who);
      check("NatCash is offered and MonCash is not", (await page.getByRole("radio", { name: /NatCash/ }).count()) === 1 && (await page.getByRole("radio", { name: /MonCash/ }).count()) === 0);
      await page.getByRole("radio", { name: /NatCash/ }).check();
      const reference = await sendReservation(page);
      check("NatCash instructions use its own number", (await bodyText(page)).includes(SHOWN.NATCASH) && (await bodyText(page)).includes(reference));
      await shot(page, "manual-11-instructions-natcash");
      await page.getByLabel("Envoyer le reçu").setInputFiles(await png("natcash"));
      await page.getByRole("button", { name: "Envoyer le reçu pour vérification" }).click();
      await until(async () => /Reçu envoyé/.test(await bodyText(page)), { timeout: 15000 });
      await ctx.close();
      const payment = await manualOf(reference);
      const detail = await admin("GET", `/admin/manual-payments/${payment.id}`);
      const confirmed = await admin("POST", `/admin/manual-payments/${payment.id}/confirm`, { amount: detail.body.amount, currency: detail.body.currency }, key());
      check("NatCash confirmation records the verified amount in the order currency", confirmed.status === 200 && confirmed.body.status === "CONFIRMED" && confirmed.body.verifiedCurrency === detail.body.currency, `${confirmed.status} ${confirmed.body?.code ?? confirmed.body?.status}`);

      await offer("MONCASH");
      await offer("NATCASH");
      const both = await listed();
      check("both methods are listed", both.includes("MONCASH") && both.includes("NATCASH"), JSON.stringify(both));
      const again = await newPage(browser);
      await reserveInBrowser(again.page, person("both"));
      check("the customer can choose either method", (await again.page.getByRole("radio", { name: /MonCash/ }).count()) === 1 && (await again.page.getByRole("radio", { name: /NatCash/ }).count()) === 1);
      await shot(again.page, "manual-12-choice-both");
      await again.ctx.close();
    });

    await run("reject-resubmit", async () => {
      section("5 and 6. Rejection, resubmission, then confirmation of the corrected receipt");
      await hide("NATCASH");
      await offer("MONCASH");
      const { page, ctx } = await newPage(browser);
      const who = person("retry");
      await reserveInBrowser(page, who);
      await page.getByRole("radio", { name: /MonCash/ }).check();
      const reference = await sendReservation(page);
      await page.getByLabel("Envoyer le reçu").setInputFiles(await png("first"));
      await page.getByRole("button", { name: "Envoyer le reçu pour vérification" }).click();
      await until(async () => /Reçu envoyé/.test(await bodyText(page)), { timeout: 15000 });
      const payment = await manualOf(reference);
      const reason = "Le reçu ne montre pas le montant. Envoyez la capture complète.";
      const rejected = await admin("POST", `/admin/manual-payments/${payment.id}/reject`, { reason, allowResubmission: true }, key());
      check("rejection keeps the reservation and records the reason", rejected.status === 200 && rejected.body.status === "REJECTED");
      const reserved = await reservationOf(reference);
      check("a rejection does not cancel the reservation", reserved.status === "PENDING_REVIEW");
      const rejectMail = await notification(reserved.id, "MANUAL_PAYMENT_REJECTED");
      check("rejection e-mail was queued", !!rejectMail);
      await page.reload();
      await settle(page, 1200);
      check("the customer sees the reason and can send another receipt", (await bodyText(page)).includes(reason) && (await page.getByRole("button", { name: "Envoyer un autre reçu" }).count()) === 1);
      await shot(page, "manual-13-rejected");
      await page.getByLabel("Envoyer le reçu").setInputFiles(await png("second"));
      await page.getByRole("button", { name: "Envoyer un autre reçu" }).click();
      await until(async () => /Reçu envoyé/.test(await bodyText(page)), { timeout: 15000 });
      const resubmitted = await alertOf(reference, "RECEIPT_RESUBMITTED");
      check("staff are alerted that a corrected receipt arrived", !!resubmitted);
      const detail = await admin("GET", `/admin/manual-payments/${payment.id}`);
      const confirmed = await admin("POST", `/admin/manual-payments/${payment.id}/confirm`, { amount: detail.body.amount, currency: detail.body.currency }, key());
      check("the corrected receipt can be confirmed", confirmed.status === 200 && confirmed.body.status === "CONFIRMED");
      const again = await admin("POST", `/admin/manual-payments/${payment.id}/confirm`, { amount: detail.body.amount, currency: detail.body.currency }, key());
      check("a second confirmation is refused", again.status >= 400, String(again.status));
      await ctx.close();
    });

    await run("pdf-and-formats", async () => {
    section("11. PDF receipts: previews for the customer and the staff; WebP is refused");
    await hide("NATCASH");
    await offer("MONCASH");
    const viewer = await launchWithPdfViewer();
    /** Records every object URL the page makes and revokes, and every policy violation. */
    const watched = async () => {
      const made = await newPage(viewer);
      await made.ctx.addInitScript(() => {
        window.__blobs = []; window.__revoked = []; window.__violations = [];
        const create = URL.createObjectURL.bind(URL);
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = (b) => { const url = create(b); const entry = { url, type: b.type, head: "" }; window.__blobs.push(entry); b.slice(0, 5).text().then((t) => { entry.head = t; }); return url; };
        URL.revokeObjectURL = (url) => { window.__revoked.push(url); revoke(url); };
        document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
      });
      return made;
    };
    /** The frame holds a verified PDF in a blob: URL, the browser's PDF viewer took it, and nothing was blocked. Returns the URL. */
    const checkPreview = async (page, title, who) => {
      const frame = page.locator(`iframe[title="${title}"]`);
      await frame.waitFor({ timeout: 15000 }).catch(() => {});
      const src = (await frame.getAttribute("src").catch(() => null)) ?? "";
      const rendered = await until(() => page.frames().some((f) => f.url().startsWith("chrome-extension://")), { timeout: 15000 });
      const seen = await page.evaluate((u) => ({ made: window.__blobs.find((b) => b.url === u), violations: window.__violations }), src);
      check(`${who}: the PDF receipt renders in a blob: frame made from the verified download, with no policy violation`, src.startsWith("blob:") && !!rendered && seen.made?.type === "application/pdf" && seen.made?.head === "%PDF-" && seen.violations.length === 0, JSON.stringify({ src: src.slice(0, 20), rendered: !!rendered, seen }));
      await shot(page, `manual-14-pdf-${who}`);
      return src;
    };
    const revoked = (page, url) => until(() => page.evaluate((u) => window.__revoked.includes(u), url), { timeout: 8000 });
    try {
      const { page, ctx } = await watched();
      const who = person("pdf");
      await reserveInBrowser(page, who);
      await page.getByRole("radio", { name: /MonCash/ }).check();
      const reference = await sendReservation(page);
      const webp = `${os.tmpdir()}/ana-e2e-${crypto.randomUUID()}.webp`;
      (await import("node:fs")).writeFileSync(webp, Buffer.from("RIFF\x01\x00\x00\x00WEBPVP8 test", "latin1"));
      await page.getByLabel("Envoyer le reçu").setInputFiles(webp);
      check("a WebP file is refused in the form", !!(await until(async () => /Formats acceptés : JPEG, PNG ou PDF\./.test(await bodyText(page)), { timeout: 8000 })));
      const disguised = await post(`/reservations/${reference}/manual-payment/receipt/uploads`, { phone: who.phone, contentType: "image/webp", sizeBytes: 100 }, { "Idempotency-Key": crypto.randomUUID() });
      check("the server refuses a WebP upload", disguised.status === 422 && disguised.body?.errors?.[0]?.code === "unsupported_type", `${disguised.status} ${JSON.stringify(disguised.body?.errors)}`);

      const pdfPath = `${os.tmpdir()}/ana-e2e-${crypto.randomUUID()}.pdf`;
      const printer = await browser.newPage();
      await printer.setContent(`<h1>Reçu de test ${reference}</h1>`);
      await printer.pdf({ path: pdfPath, width: "400px", height: "300px" });
      await printer.close();
      await page.getByLabel("Envoyer le reçu").setInputFiles(pdfPath);
      await page.getByRole("button", { name: "Envoyer le reçu pour vérification" }).click();
      check("the PDF receipt is accepted", !!(await until(async () => /Reçu envoyé/.test(await bodyText(page)), { timeout: 15000 })));
      await page.getByRole("button", { name: "Voir le reçu envoyé" }).click();
      const mine = await checkPreview(page, "Aperçu du reçu sélectionné", "customer");
      await page.locator("main").getByRole("link", { name: "Continuer à parcourir" }).first().click();
      await page.waitForURL(/\/fr\/products/, { timeout: 10000 }).catch(() => {});
      check("customer: the URL is revoked when the screen is left", !!(await revoked(page, mine)));
      await ctx.close();

      const payment = await manualOf(reference);
      const staff = await watched();
      await staff.page.goto(`${env.WEB}/fr/auth/login?next=${encodeURIComponent(`/admin/manual-payments/${payment.id}`)}`);
      await settle(staff.page);
      await staff.page.getByLabel("E-mail").fill(env.STAFF_EMAIL);
      await staff.page.getByLabel("Mot de passe", { exact: true }).fill(env.STAFF_PASSWORD);
      await staff.page.getByRole("button", { name: "Se connecter", exact: true }).click();
      await staff.page.getByRole("button", { name: "Ouvrir le reçu" }).click({ timeout: 30000 });
      const theirs = await checkPreview(staff.page, "Reçu", "staff");
      await staff.page.getByRole("link", { name: /Retour à la liste/ }).first().click();
      await staff.page.waitForURL(/\/admin\/manual-payments(\?|$)/, { timeout: 10000 }).catch(() => {});
      check("staff: the URL is revoked when the screen is left", !!(await revoked(staff.page, theirs)));
      await staff.ctx.close();

      const nobody = await post(`/admin/manual-payments/${payment.id}/receipts/current/download-url`, {});
      const wrongPhone = await post(`/reservations/${reference}/manual-payment/receipts/${(await customerStatus(reference, who.phone)).body.payment.receipts[0].id}/download-url`, { phone: uniqPhone() });
      check("no download link without the staff permission or the ownership proof", nobody.status === 401 && wrongPhone.status === 404, `${nobody.status}/${wrongPhone.status}`);
    } finally {
      await viewer.close();
    }
  });

  await run("access-and-snapshot", async () => {
      section("7 to 10. Receipt privacy, unauthorized confirmation, configuration snapshot");
      await offer("MONCASH");
      const product = await (await fetch(`${env.API}/api/v1/products/tapis-de-sol`)).json();
      const reserve = async (phone) => {
        const r = await fetch(`${env.API}/api/v1/reservations`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ paymentMethod: "MONCASH", lines: [{ productId: product.id, quantity: 1, currency: "HTG" }], contact: { firstName: "Acces", lastName: "Test", dialCode: "+509", phone, email: `${phone}@example.test` }, locale: "fr", acknowledgedTerms: true }) });
        return { status: r.status, body: await r.json() };
      };
      const ownerPhone = uniqPhone();
      const otherPhone = uniqPhone();
      const owner = await reserve(ownerPhone);
      await reserve(otherPhone);
      const bytes = await (await import("node:fs/promises")).readFile(await png("private"));
      const base = `/reservations/${owner.body.reference}/manual-payment`;
      const ticket = await post(`${base}/receipt/uploads`, { phone: ownerPhone, contentType: "image/png", sizeBytes: bytes.length }, { "Idempotency-Key": crypto.randomUUID() });
      const put = () => fetch(ticket.body.upload.url, { method: "PUT", headers: ticket.body.upload.headers, body: bytes });
      const sent = await put();
      const temporary = new URL(ticket.body.upload.url);
      const unsigned = await fetch(`${temporary.origin}${temporary.pathname}`);
      check("the temporary upload is private", ticket.status === 201 && sent.status === 200 && [401, 403].includes(unsigned.status), `${ticket.status}/${sent.status}/${unsigned.status}`);
      const hijack = await post(`${base}/receipt/uploads/${ticket.body.uploadId}/complete`, { phone: otherPhone });
      check("another customer cannot complete the upload", hijack.status === 404, String(hijack.status));
      const uploaded = await post(`${base}/receipt/uploads/${ticket.body.uploadId}/complete`, { phone: ownerPhone });
      const repeated = await post(`${base}/receipt/uploads/${ticket.body.uploadId}/complete`, { phone: ownerPhone });
      check("completing twice records one receipt", uploaded.status === 201 && repeated.status === 201 && repeated.body.payment.receipts.length === 1, `${uploaded.status}/${repeated.status}`);
      const receiptId = uploaded.body.payment.receipts.find((item) => item.current).id;
      const foreign = await post(`${base}/receipts/${receiptId}/download-url`, { phone: otherPhone });
      check("another customer cannot read the receipt", uploaded.status === 201 && foreign.status === 404, `${uploaded.status}/${foreign.status}`);
      const link = await post(`${base}/receipts/${receiptId}/download-url`, { phone: ownerPhone });
      await put(); // the upload URL is still valid: it only reaches the temporary key
      const read = await fetch(link.body.url);
      check("the owner reads exactly the verified bytes through a link that expires within two minutes", read.status === 200 && Buffer.from(await read.arrayBuffer()).equals(bytes) && Date.parse(link.body.expiresAt) - Date.now() < 120_000, String(read.status));
      const permanent = new URL(link.body.url);
      check("the receipt has no permanent URL", [401, 403].includes((await fetch(`${permanent.origin}${permanent.pathname}`)).status));
      const anonymousStaff = await post(`/admin/manual-payments/${(await manualOf(owner.body.reference)).id}/receipts/current/download-url`, {});
      check("anonymous caller gets no staff download link", anonymousStaff.status === 401, String(anonymousStaff.status));
      const first = await customerStatus(owner.body.reference, ownerPhone);
      const snapshot = first.body.payment.recipientPhone;
      await saveMethod("MONCASH", "+50938120009", true);
      const after = await customerStatus(owner.body.reference, ownerPhone);
      check("changing the store number leaves the pending payment's number unchanged", after.body.payment.recipientPhone === snapshot && snapshot === PHONE.MONCASH, after.body.payment.recipientPhone);
      const listedAfter = await listed();
      check("the method stays offered after the number change", listedAfter.includes("MONCASH"));

      const SK = process.env.E2E_SUPABASE_SECRET_KEY;
      if (SK) {
        const email = `counter-${Date.now()}@example.test`;
        const password = "Str0ng-pass-1";
        await fetch(`${env.SB}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SK, Authorization: `Bearer ${SK}`, "Content-Type": "application/json" }, body: JSON.stringify({ email, password, email_confirm: true }) });
        const customerToken = (await (await fetch(`${env.SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).access_token;
        const deniedCustomer = await fetch(`${env.API}/api/v1/admin/manual-payments/${(await manualOf(owner.body.reference)).id}/confirm`, { method: "POST", headers: { Authorization: `Bearer ${customerToken}`, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ amount: "1.00", currency: "HTG" }) });
        check("a customer cannot confirm their own payment", deniedCustomer.status === 403, String(deniedCustomer.status));
        const invite = await admin("POST", "/admin/staff/invitations", { note: "manual payment e2e", role: "STAFF" });
        const staffToken = customerToken;
        const joined = await fetch(`${env.API}/api/v1/me/staff-invitation`, { method: "POST", headers: { Authorization: `Bearer ${staffToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ code: invite.body.code }) });
        const counter = (await (await fetch(`${env.SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).access_token;
        const deniedStaff = await fetch(`${env.API}/api/v1/admin/manual-payments/${(await manualOf(owner.body.reference)).id}/confirm`, { method: "POST", headers: { Authorization: `Bearer ${counter}`, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ amount: "1.00", currency: "HTG" }) });
        check("counter staff cannot verify a payment", joined.status === 200 && deniedStaff.status === 403, `${joined.status}/${deniedStaff.status}`);
        const noLink = await post(`/admin/manual-payments/${(await manualOf(owner.body.reference)).id}/receipts/current/download-url`, {}, { Authorization: `Bearer ${counter}` });
        check("counter staff get no receipt download link", noLink.status === 403, String(noLink.status));
      } else {
        blockedJourney("customer account and counter-staff confirmation refusals", "E2E_SUPABASE_SECRET_KEY of the dedicated test project");
      }
    });
  }
} finally {
  for (const method of original) {
    const current = (await settings())?.methods?.find((m) => m.method === method.method);
    if (!current) continue;
    if (method.phone) await admin("PUT", `/admin/settings/payment-methods/${method.method}`, { phone: method.phone, enabled: method.enabled, version: current.version });
    else if (current.phone || current.enabled) await admin("DELETE", `/admin/settings/payment-methods/${method.method}?version=${current.version}`);
  }
  await browser.close();
}
process.exit(results.some((r) => !r.ok) || blocked.length > 0 ? 1 : 0);
