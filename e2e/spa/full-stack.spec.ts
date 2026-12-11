/**
 * FULL-STACK acceptance journeys (no stubs): the static build on the production static host, the real Spring Boot API, a real Supabase Auth (GoTrue), PostgreSQL and S3-compatible
 * object storage. Runs only with the environment written by e2e/stack/up.sh (docs/e2e.md, "Local full stack"); otherwise every test is skipped, never "passed".
 *
 *   E2E_FULL_STACK=1 WEB_URL API_URL SUPABASE_URL SUPABASE_PUBLIC_KEY STAFF_EMAIL STAFF_PASSWORD [E2E_SUPABASE_SECRET_KEY (runner only: creates the customer test identity)]
 *   npx playwright test --project=full-stack
 *
 * Every business outcome is read back from the API (statuses, stock, balances), so a screen that merely LOOKS right cannot pass. The data it creates is the dedicated
 * test store's (seeded by e2e/storefront/seed.py); nothing here may point at a shared or production environment (scripts/e2e-target-guard.mjs is the same rule for the node suites).
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

const env = {
  web: process.env.WEB_URL ?? "",
  api: (process.env.API_URL ?? "").replace(/\/$/, ""),
  sb: (process.env.SUPABASE_URL ?? "").replace(/\/$/, ""),
  key: process.env.SUPABASE_PUBLIC_KEY ?? "",
  staffEmail: process.env.STAFF_EMAIL ?? "",
  staffPassword: process.env.STAFF_PASSWORD ?? "",
  secret: process.env.E2E_SUPABASE_SECRET_KEY ?? "",
};
const LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/;
const ready = process.env.E2E_FULL_STACK === "1" && [env.web, env.api, env.sb].every((u) => LOOPBACK.test(u)) && !!env.key && !!env.staffEmail && !!env.staffPassword;
test.skip(!ready, "full-stack environment not configured (e2e/stack/up.sh): these journeys are NOT verified by this run");

// ---------- API helpers (verification side) ----------
async function token(email: string, password: string): Promise<string> {
  const r = await fetch(`${env.sb}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.key, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  expect(r.status, `sign-in of ${email}`).toBe(200);
  return (await r.json()).access_token;
}
async function api(path: string, init: { method?: string; token?: string; body?: unknown; key?: boolean } = {}) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.key) headers["Idempotency-Key"] = randomUUID();
  const r = await fetch(`${env.api}/api/v1${path}`, { method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : null };
}
async function position(staff: string, productId: string) {
  const page = (await api(`/admin/inventory?productId=${productId}`, { token: staff })).json;
  const p = page.items.find((i: { variantId: string | null }) => !i.variantId);
  return { onHand: Number(p.onHand), reserved: Number(p.reserved) };
}
async function reservationByRef(staff: string, reference: string) {
  const list = (await api(`/admin/reservations?q=${encodeURIComponent(reference)}`, { token: staff })).json;
  const row = list.items.find((i: { reference: string }) => i.reference === reference);
  return (await api(`/admin/reservations/${row.id}`, { token: staff })).json;
}

// ---------- UI helpers ----------
/** E2E_EVIDENCE_DIR: where to save screenshots of the key screens (docs/migration/evidence for the acceptance report). */
const shot = async (page: Page, name: string) => { if (process.env.E2E_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.E2E_EVIDENCE_DIR}/${name}.png`, fullPage: false }); };
async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`${env.web}/auth/login?next=${encodeURIComponent(next)}&lang=fr`);
  await page.getByLabel(/e-mail/i).fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
}
async function act(page: Page, action: string, confirm: string, fill?: (dialog: ReturnType<Page["getByRole"]>) => Promise<void>) {
  await page.getByRole("button", { name: action, exact: true }).click();
  const dialog = page.getByRole("dialog");
  if (fill) await fill(dialog);
  await dialog.getByRole("button", { name: confirm, exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
}

async function track(page: Page, reference: string) {
  if (!page.url().includes(`/reservations/${reference}`)) await page.goto(`${env.web}/reservations/${reference}`);
  const phone = page.getByLabel("Téléphone");
  const heading = page.getByRole("heading", { level: 1 }).filter({ hasText: reference });
  await expect(phone.or(heading)).toBeVisible({ timeout: 15_000 });
  if (await phone.isVisible()) {
    await phone.fill(phones.get(reference)!);
    await page.getByRole("button", { name: "Afficher", exact: true }).click();
  }
  await expect(heading).toBeVisible({ timeout: 15_000 });
}

/** Guest checkout through the real UI; returns the reference shown on the confirmation page. */
/** A fresh Haitian number per checkout: the server limits how many reservations one guest phone may have pending (guest_pending_limit). */
const phones = new Map<string, string>();
const newPhone = () => `37${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;

async function guestReserve(page: Page, slug: string, quantity: number): Promise<string> {
  const phone = newPhone();
  await page.goto(`${env.web}/products/${slug}`);
  await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await page.goto(`${env.web}/cart`);
  const qty = page.getByRole("textbox", { name: /Quantité de/ });
  await qty.fill(String(quantity)); await qty.press("Tab");
  await page.getByRole("link", { name: "Passer à la caisse" }).or(page.getByRole("button", { name: "Passer à la caisse" })).first().click();
  await page.getByLabel("Prénom").fill("Marie");
  await page.getByLabel("Nom", { exact: true }).fill("Essai");
  await page.getByLabel("Téléphone").fill(phone);
  await page.getByRole("button", { name: "Continuer vers la réception" }).click();
  await page.getByRole("button", { name: "Continuer vers le paiement" }).click();
  await page.locator('label:has(input[name="payment-method"])').filter({ hasText: "Espèces au retrait" }).click();
  await page.getByRole("button", { name: "Vérifier ma commande" }).click();
  await page.getByLabel(/lu et j.accepte/).check();
  await page.getByRole("button", { name: "Passer la commande" }).click();
  await page.waitForURL(/\/reserve\/confirmation\/ANA-/, { timeout: 20_000 });
  const reference = page.url().match(/ANA-[A-Z0-9]+/)![0];
  phones.set(reference, phone);
  return reference;
}

let staff = "";
let rug: { id: string; slug: string };
test.beforeAll(async () => {
  staff = await token(env.staffEmail, env.staffPassword);
  const p = (await api("/products/tapis-de-sol")).json;
  rug = { id: p.id, slug: p.slug };
  // Setup only: the other suites of a run reserve the same test product. Restock it (a recorded RECEPTION movement, through the staff API) so these journeys do not
  // depend on the order suites ran in. Each test still measures its own stock DELTAS.
  const inv = (await api(`/admin/inventory?productId=${rug.id}`, { token: staff })).json.items.find((i: { variantId: string | null }) => !i.variantId);
  const available = Number(inv.onHand) - Number(inv.reserved);
  if (available < 20) {
    const r = await api(`/admin/inventory/${inv.id}/adjustments`, { method: "POST", token: staff, key: true, body: { type: "ADD", quantity: 20 - available, reason: "RECEPTION", note: "e2e full-stack restock" } });
    expect(r.status).toBe(201);
  }
});

test("customer: browse → search → product → cart → reservation → status, and the stock is held by the server", async ({ page }) => {
  const apiOrigins = new Set<string>();
  page.on("request", (r) => { if (/\/api\/v1\//.test(r.url())) apiOrigins.add(new URL(r.url()).origin); });

  await page.goto(`${env.web}/`);
  await expect(page.getByRole("link", { name: "Maison" }).first()).toBeVisible();                       // categories from the API
  await page.getByRole("link", { name: "Maison" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Maison");

  await page.goto(`${env.web}/search?q=tapis`);
  await expect(page.getByRole("link", { name: /Tapis de sol/ }).first()).toBeVisible();
  await page.getByRole("link", { name: /Tapis de sol/ }).first().click();
  await expect(page).toHaveURL(/\/products\/tapis-de-sol/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tapis de sol");

  const before = await position(staff, rug.id);
  const reference = await guestReserve(page, rug.slug, 2);
  await expect(page.getByText("Reçue").first()).toBeVisible();
  await shot(page, "full-stack-1-confirmation");

  // The server decided: PENDING, price snapshot from the server, 2 units held (available = onHand - reserved).
  const r = await reservationByRef(staff, reference);
  expect(r.status).toBe("PENDING_REVIEW");
  expect(r.lines.map((l: { quantity: number; currency: string }) => [l.quantity, l.currency])).toEqual([[2, "HTG"]]);
  const after = await position(staff, rug.id);
  expect(after.reserved - before.reserved).toBe(2);
  expect(after.onHand).toBe(before.onHand);

  // Tracking: this tab already holds reference + phone (tab-scoped); a NEW browser context must prove them to the server.
  await track(page, reference);
  const other = await page.context().browser()!.newPage();
  await other.goto(`${env.web}/reservations/${reference}`);
  await expect(other.getByLabel("Téléphone")).toBeVisible();
  await track(other, reference);
  await expect(other.getByText("Reçue").first()).toBeVisible();
  await shot(other, "full-stack-2-tracking");
  await other.close();
  await expect(page.getByText("Reçue").first()).toBeVisible();

  expect([...apiOrigins]).toEqual([new URL(env.api).origin]);                                             // direct API calls only, never the site's origin
});

test("staff: sign in → review → confirm → internal note → prepare → ready → cash payment → collect; the server enforces each rule", async ({ page, browser }) => {
  const guest = await browser.newPage();
  const reference = await guestReserve(guest, rug.slug, 1);
  await guest.close();
  const held = await position(staff, rug.id);

  await signIn(page, env.staffEmail, env.staffPassword, "/admin");
  await page.waitForURL(/\/admin\/dashboard/);
  await page.goto(`${env.web}/admin/reservations/${reference}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(reference);

  // Collecting before payment is refused BY THE SERVER, whatever the UI offers.
  const id = (await reservationByRef(staff, reference)).id;
  expect((await api(`/admin/reservations/${id}/collect`, { method: "POST", token: staff })).status).toBe(409);

  await act(page, "Confirmer", "Confirmer la commande");
  await expect.poll(async () => (await reservationByRef(staff, reference)).status).toBe("CONFIRMED");

  await act(page, "Note interne", "Ajouter", async (d) => { await d.getByRole("textbox").fill("Vérifié par le test d'acceptation"); });
  const withNote = await reservationByRef(staff, reference);
  expect(JSON.stringify(withNote.notes ?? withNote)).toContain("Vérifié par le test d'acceptation");
  // An internal note never reaches the customer view.
  const customerView = await api(`/reservations/lookup`, { method: "POST", body: { reference, phone: `+509 ${phones.get(reference)}` } });
  expect(customerView.status).toBe(200);
  expect(customerView.json.reference).toBe(reference);
  expect(JSON.stringify(customerView.json)).not.toContain("Vérifié par le test d'acceptation");
  // The lookup is enumeration-resistant: a wrong phone gets the same 404 as an unknown reference.
  const wrong = await api(`/reservations/lookup`, { method: "POST", body: { reference, phone: "+509 3999 9999" } });
  const unknown = await api(`/reservations/lookup`, { method: "POST", body: { reference: "ANA-ZZZZZZ", phone: `+509 ${phones.get(reference)}` } });
  expect([wrong.status, wrong.json.code, wrong.json.detail]).toEqual([unknown.status, unknown.json.code, unknown.json.detail]);

  // A payment before READY is refused by the server.
  expect((await api(`/admin/reservations/${id}/payments`, { method: "POST", token: staff, key: true, body: { amount: "3500.00", currency: "HTG" } })).status).toBeGreaterThanOrEqual(400);

  await act(page, "Commencer la préparation", "Commencer");
  await expect.poll(async () => (await reservationByRef(staff, reference)).status).toBe("PREPARING");
  await act(page, "Marquer prête à retirer", "Marquer prête");
  await expect.poll(async () => (await reservationByRef(staff, reference)).status).toBe("READY_FOR_PICKUP");

  // Overpayment is refused (cash never exceeds the balance of its currency).
  expect((await api(`/admin/reservations/${id}/payments`, { method: "POST", token: staff, key: true, body: { amount: "999999.00", currency: "HTG" } })).json.code).toBe("overpayment_not_allowed");

  await act(page, "Enregistrer le paiement", "Enregistrer le paiement", async (d) => { await d.getByLabel(/Montant reçu \(HTG\)/).fill("3500.00"); });
  await expect.poll(async () => (await reservationByRef(staff, reference)).paymentStatus).toBe("PAID");

  await act(page, "Terminer le retrait", "Terminer le retrait", async (d) => { await d.getByLabel(/Je confirme que les produits ont été remis/).check(); });
  await expect.poll(async () => (await reservationByRef(staff, reference)).status).toBe("COLLECTED");
  await page.reload(); await expect(page.getByText(/Retirée/).first()).toBeVisible();
  await shot(page, "full-stack-3-staff-collected");

  // Collection deducted the stock exactly once and released the hold.
  const done = await position(staff, rug.id);
  expect(held.onHand - done.onHand).toBe(1);
  expect(held.reserved - done.reserved).toBe(1);
  const reconciliation = (await api(`/admin/reservations/${id}/reconciliation`, { token: staff })).json;
  expect(reconciliation.consistent).toBe(true);
});

test("staff: rejection needs a reason, releases the stock, and the customer sees it", async ({ page, browser }) => {
  const guest = await browser.newPage();
  const reference = await guestReserve(guest, rug.slug, 3);
  const held = await position(staff, rug.id);

  await signIn(page, env.staffEmail, env.staffPassword, "/admin");
  await page.waitForURL(/\/admin\/dashboard/);
  await page.goto(`${env.web}/admin/reservations/${reference}`);
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Motif du refus").selectOption("QUANTITY_UNAVAILABLE");
  await dialog.getByRole("button", { name: "Refuser la commande" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  await expect.poll(async () => (await reservationByRef(staff, reference)).status).toBe("REJECTED");
  expect(held.reserved - (await position(staff, rug.id)).reserved).toBe(3);

  await guest.goto(`${env.web}/reservations/${reference}`);
  await track(guest, reference);
  await expect(guest.getByText(/Refusée/).first()).toBeVisible();
  await guest.close();
});

test("authorization: anonymous 401, a customer 403 on every staff operation (direct API calls), the admin UI denies the customer", async ({ page }) => {
  test.skip(!env.secret, "needs the runner-side E2E_SUPABASE_SECRET_KEY to create a customer test identity");
  const email = `e2e+customer-${Date.now()}@ana-depot.test`;
  const password = `e2e-${randomUUID()}`;
  const created = await fetch(`${env.sb}/auth/v1/admin/users`, {
    method: "POST", headers: { apikey: env.secret, Authorization: `Bearer ${env.secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { first_name: "Client", locale: "fr" } }),
  });
  expect(created.status).toBe(200);
  const userId = (await created.json()).id;
  try {
    const customer = await token(email, password);
    expect((await api("/me", { token: customer })).json.staff).toBe(false);
    const probes: [string, string, unknown?][] = [
      ["GET", "/admin/reservations"], ["GET", "/admin/inventory"], ["GET", "/admin/customers"], ["GET", "/admin/settings/pickup"],
      ["POST", "/admin/categories", { slug: "x", name: { fr: "x", ht: "x" } }],
      ["POST", `/admin/products/${rug.id}/images/uploads`, { contentType: "image/png", sizeBytes: 10 }],
      ["POST", "/admin/inventory", { productId: rug.id }],
    ];
    for (const [method, path, body] of probes) {
      expect((await api(path, { method, body })).status, `anonymous ${method} ${path}`).toBe(401);
      expect((await api(path, { method, body, token: customer, key: true })).status, `customer ${method} ${path}`).toBe(403);
      expect((await api(path, { method, body, token: "not.a.token", key: true })).status, `forged token ${method} ${path}`).toBe(401);
    }
    await signIn(page, email, password, "/admin");
    await expect(page.getByRole("heading", { name: "Accès refusé" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(email)).toBeVisible();
    await shot(page, "full-stack-4-customer-denied");
    await expect(page.getByRole("navigation", { name: /administration/i })).toHaveCount(0);
  } finally {
    await fetch(`${env.sb}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: { apikey: env.secret, Authorization: `Bearer ${env.secret}` } });
  }
});

test("storage: presigned ticket → direct PUT → server verification → public URL → order → delete; size, type and signature are enforced", async () => {
  const png = readFileSync("public/icons/icon-192.png");                                       // a real PNG: the server checks the file signature
  const ticket = async (contentType: string, sizeBytes: number) => api(`/admin/products/${rug.id}/images/uploads`, { method: "POST", token: staff, body: { contentType, sizeBytes } });

  expect((await ticket("image/gif", png.length)).json.code).toBe("upload_type_not_allowed");
  expect((await ticket("image/png", 50 * 1024 * 1024)).json.code).toBe("upload_too_large");

  const t = (await ticket("image/png", png.length)).json;
  expect(new URL(t.upload.url).origin).not.toBe(new URL(env.api).origin);                    // the bytes go to object storage, not through the API
  expect(t.upload.url).toMatch(/X-Amz-Signature=/);
  expect(JSON.stringify(t)).not.toMatch(/secret|AccessKeyId"\s*:/i);                         // no credential in the ticket (the signature is scoped to this one object)
  const put = await fetch(t.upload.url, { method: "PUT", headers: t.upload.headers, body: png });
  expect(put.status).toBe(200);
  const completed = await api(`/admin/products/${rug.id}/images/uploads/${t.uploadId}/complete`, { method: "POST", token: staff });
  expect(completed.status, JSON.stringify(completed.json)).toBe(200);
  const image = completed.json;
  expect(image.url).toMatch(/^https?:\/\//);
  expect((await fetch(image.url)).status).toBe(200);                                          // public retrieval at the configured asset URL
  const listed = (await api(`/admin/products/${rug.id}/images`, { token: staff })).json.items;
  expect(listed.map((i: { id: string }) => i.id)).toContain(image.id);                         // metadata persisted

  // Replacement order and deletion (the stored object is removed too).
  const reordered = (await api(`/admin/products/${rug.id}/images/order`, { method: "PUT", token: staff, body: { imageIds: [image.id, ...listed.filter((i: { id: string }) => i.id !== image.id).map((i: { id: string }) => i.id)] } })).json;
  expect(reordered.items[0].id).toBe(image.id);
  expect((await api(`/admin/products/${rug.id}/images/${image.id}`, { method: "DELETE", token: staff })).status).toBe(204);
  expect((await fetch(image.url)).status).toBeGreaterThanOrEqual(400);

  // A file whose bytes are not the declared type is refused and deleted by the server.
  const fake = Buffer.from("this is not a png!!");
  const t2 = (await ticket("image/png", fake.length)).json;
  expect((await fetch(t2.upload.url, { method: "PUT", headers: t2.upload.headers, body: fake })).status).toBe(200);
  expect((await api(`/admin/products/${rug.id}/images/uploads/${t2.uploadId}/complete`, { method: "POST", token: staff })).json.code).toBe("upload_signature_mismatch");
  // Completing without uploading is refused.
  const t3 = (await ticket("image/png", png.length)).json;
  expect((await api(`/admin/products/${rug.id}/images/uploads/${t3.uploadId}/complete`, { method: "POST", token: staff })).json.code).toBe("upload_missing");
});
