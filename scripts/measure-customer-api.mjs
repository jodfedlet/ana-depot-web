#!/usr/bin/env node
/**
 * MEASURED latency of the calls the ORDER MODEL added or leans on ("most ordered" sort, delivery info, checkout quote, placing an order, the staff overview with its
 * open-work counts) on the DISPOSABLE local stack, one request at a time. It complements scripts/measure-latency.mjs (listing, detail, search, admin lists, the staff
 * write operations) and, for load, scripts/measure-concurrency.mjs and the k6 baseline. Target: each call's p95 <= TARGET_MS (default 1000), which is the product objective for normal
 * customer requests. Run it through the stack environment (testing/run.mjs up, then `source .e2e-state/env.sh`) or any dedicated test stack:
 *
 *   node scripts/measure-customer-api.mjs [samples=40] [orders=150]
 *
 * It first places `orders` real orders through the API (so the "most ordered" sort and the overview have data to work on), then samples each call, drops the
 * first 5 samples (JIT/cache warm-up, reported separately) and prints p50 / p95 / max. Exit 1 when a call exceeds the target or answers 5xx.
 * The numbers describe THIS machine and THIS data volume only; they are not a production capacity claim.
 */
import crypto from "node:crypto";
import { TargetRefused, assertDedicatedTestTarget } from "./e2e-target-guard.mjs";

try { await assertDedicatedTestTarget({ needWeb: false }); } catch (e) { console.error(e instanceof TargetRefused ? e.message : String(e)); process.exit(2); }
const API = process.env.API_URL, SB = process.env.SUPABASE_URL;
const SAMPLES = Number(process.argv[2] ?? 40), ORDERS = Number(process.argv[3] ?? 150), TARGET = Number(process.env.TARGET_MS ?? 1000), WARM = 5;
const uuid = () => crypto.randomUUID();

const token = (await (await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: process.env.SUPABASE_PUBLIC_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: process.env.STAFF_EMAIL, password: process.env.STAFF_PASSWORD }) })).json()).access_token;
async function call(method, path, body, headers = {}) {
  const t0 = performance.now();
  const r = await fetch(`${API}/api/v1${path}`, { method, headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: r.status, body: json, ms: performance.now() - t0 };
}
const staff = (method, path, body) => call(method, path, body, { Authorization: `Bearer ${token}`, ...(method === "GET" ? {} : { "Idempotency-Key": uuid() }) });

const products = (await call("GET", "/products?size=50")).body.items.filter((p) => !(p.variants ?? []).length && p.availability !== "OUT_OF_STOCK" && (p.prices ?? []).some((x) => x.currency === "HTG"));
if (!products.length) { console.error("no listed product without variants priced in HTG: seed the store first"); process.exit(2); }
const slug = products[0].slug;

const pct = (s, p) => s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
let bad = 0;

// ---- the writes first (stock is still free): placing an order, one at a time ----
const placed = [];
const placeMs = [];
for (let i = 0; i < Math.min(SAMPLES, 20); i++) {
  const r = await call("POST", "/reservations", { lines: [{ productId: products[0].id, quantity: 1, currency: "HTG" }], contact: { firstName: "Mesure", lastName: `Ecriture${i}`, dialCode: "+509", phone: `37${String(100000 + i).padStart(6, "0")}`, email: `write-${i}-${uuid().slice(0, 6)}@example.test` }, locale: "fr", acknowledgedTerms: true }, { "Idempotency-Key": uuid() });
  if (r.status === 201) { placeMs.push(r.ms); placed.push(r.body.id); }
}
placeMs.sort((a, b) => a - b);
if (placeMs.length) {
  const p95 = pct(placeMs, 95);
  if (p95 > TARGET) bad++;
  console.log(`${"POST /reservations (place an order)".padEnd(46)}${"201".padEnd(9)}${"-".padStart(6)}${pct(placeMs, 50).toFixed(0).padStart(7)}${p95.toFixed(0).padStart(8)}${placeMs[placeMs.length - 1].toFixed(0).padStart(8)}${p95 > TARGET ? "   OVER TARGET" : ""}   (${placeMs.length} orders)`);
} else console.log("POST /reservations: no order could be placed (stock/limits): not measured");

// ---- data volume: real orders through the real API (each is a pending order; stock holds are released by cancelling them afterwards) ----
let refused = 0;
for (let i = 0; i < ORDERS; i++) {
  const p = products[i % products.length];
  const r = await call("POST", "/reservations", { lines: [{ productId: p.id, quantity: 1, currency: "HTG" }], contact: { firstName: "Mesure", lastName: `Latence${i}`, dialCode: "+509", phone: `38${String(100000 + i).padStart(6, "0")}`, email: `latency-${i}-${uuid().slice(0, 6)}@example.test` }, locale: "fr", acknowledgedTerms: true }, { "Idempotency-Key": uuid() });
  if (r.status === 201) placed.push(r.body.id); else refused++;
}
console.log(`data: ${placed.length} orders placed through the API${refused ? ` (${refused} refused: stock, limits or terms; unchanged by this script)` : ""}, ${products.length} products measured against\n`);

const zone = (await call("GET", "/store/delivery")).body?.zones?.[0];
const quoteBody = { lines: [{ productId: products[0].id, quantity: 2, currency: "HTG" }], ...(zone?.areas?.[0] ? { delivery: { department: zone.areas[0].department, commune: zone.areas[0].commune ?? undefined } } : {}) };
const cases = [
  ["GET  /products?size=12 (home, catalog)", () => call("GET", "/products?size=12")],
  ["GET  /products?sort=newest", () => call("GET", "/products?sort=newest&size=8")],
  ["GET  /products?sort=popular", () => call("GET", "/products?sort=popular&size=8")],
  ["GET  /products?wholesale=true", () => call("GET", "/products?wholesale=true&size=12")],
  ["GET  /products/search?q=", () => call("GET", "/products/search?q=tube&size=12")],
  ["GET  /products/{slug}", () => call("GET", `/products/${slug}`)],
  ["GET  /categories", () => call("GET", "/categories")],
  ["GET  /store/pickup", () => call("GET", "/store/pickup")],
  ["GET  /store/delivery", () => call("GET", "/store/delivery")],
  ["GET  /store/payment-options", () => call("GET", "/store/payment-options")],
  [`POST /store/checkout-quote${zone ? " (with address)" : ""}`, () => call("POST", "/store/checkout-quote", quoteBody)],
  ["GET  /admin/reports/overview (staff)", () => staff("GET", "/admin/reports/overview")],
  ["GET  /admin/reservations (staff)", () => staff("GET", "/admin/reservations?size=20")],
];

console.log("call".padEnd(46) + "status   warm-up   p50     p95     max   (ms)");
for (const [label, f] of cases) {
  const ms = []; let first = 0, limited = 0; const statuses = new Set();
  for (let i = 0; i < SAMPLES + WARM; i++) {
    const r = await f();
    if (r.status === 429) { limited++; continue; }   // the rate limiter doing its job (per client address): not a latency sample
    statuses.add(r.status);
    if (i < WARM) first = Math.max(first, r.ms); else ms.push(r.ms);
  }
  ms.sort((a, b) => a - b);
  if (!ms.length) { bad++; console.log(`${label.padEnd(46)}every sample was rate limited (429): wait a minute and run again`); continue; }
  const p95 = pct(ms, 95), has5xx = [...statuses].some((s) => s >= 500), over = p95 > TARGET, notOk = [...statuses].some((s) => s >= 400);
  if (has5xx || over || notOk) bad++;
  console.log(`${label.padEnd(46)}${[...statuses].join("/").padEnd(9)}${first.toFixed(0).padStart(6)}${pct(ms, 50).toFixed(0).padStart(7)}${p95.toFixed(0).padStart(8)}${ms[ms.length - 1].toFixed(0).padStart(8)}${over ? "   OVER TARGET" : ""}${has5xx ? "   5xx" : notOk ? "   non-2xx" : ""}${limited ? `   (${limited} rate-limited, not timed)` : ""}`);
}

// ---- put the stack back: cancel what this script placed, so its stock holds do not linger ----
let cancelled = 0;
for (const id of placed) { const r = await staff("POST", `/admin/reservations/${id}/cancel`, { reason: "Latency measurement data" }); if (r.status < 300) cancelled++; }
console.log(`\ncleanup: ${cancelled}/${placed.length} measurement orders cancelled`);
console.log(bad ? `\n${bad} call(s) over the ${TARGET} ms target or not 2xx` : `\nEvery measured call: p95 <= ${TARGET} ms, all 2xx`);
process.exit(bad ? 1 : 0);
