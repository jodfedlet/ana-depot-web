/**
 * k6 LOAD of the critical APIs (docs/testing/performance.md). Run by testing/performance/k6.mjs against the LOCAL stack only.
 * Scenarios at a fixed arrival rate (an open model: the load does not slow down when the server does):
 *   browse   anonymous catalog reads (home, catalog, product detail / cart check, search, pickup, payment options)
 *   staff    signed-in staff: application context (/me), reservation list, product list, reports overview
 *   reserve  one customer + staff cycle per iteration: guest reservation (Idempotency-Key) -> customer lookup (reference + phone) -> staff finds it -> staff accepts it
 *            on a product created for the run with a large stock (retired by the wrapper afterwards)
 * Profiles (ANA_LOAD_PROFILE):
 *   baseline (default)  ANA_LOAD_RATE browse req/s (default 20) for ANA_LOAD_DURATION (default 60s): the gate of the full regression
 *   spike               browse ramps 0 -> 5x rate in 10 s, holds 20 s, drops: the latency of a sudden burst
 *   soak                the baseline rates for ANA_LOAD_DURATION (set it to 10m or more): drift, leaks, pool exhaustion
 * Thresholds (the release targets of the brief): p95 < 1000 ms and p99 < 2000 ms for every scenario, errors < 1 %. The rates are a BASELINE for one
 * developer machine running the whole stack: they say nothing about production capacity, TLS or a mobile network.
 */
import http from "k6/http";
import { check } from "k6";
import { Rate } from "k6/metrics";

const API = __ENV.API_URL;
const TOKEN = __ENV.ANA_LOAD_STAFF_TOKEN;
const PRODUCT = JSON.parse(__ENV.ANA_LOAD_PRODUCT);          // { id, slug, word }
const RATE = Number(__ENV.ANA_LOAD_RATE ?? 20);              // browse requests per second
const DURATION = __ENV.ANA_LOAD_DURATION ?? "60s";
const PROFILE = __ENV.ANA_LOAD_PROFILE ?? "baseline";
const errors = new Rate("errors");

const browseScenario = PROFILE === "spike"
  ? { executor: "ramping-arrival-rate", startRate: 0, timeUnit: "1s", preAllocatedVUs: 50, maxVUs: 200, exec: "browse",
      stages: [{ target: RATE * 5, duration: "10s" }, { target: RATE * 5, duration: "20s" }, { target: 0, duration: "5s" }] }
  : { executor: "constant-arrival-rate", rate: RATE, timeUnit: "1s", duration: DURATION, preAllocatedVUs: 20, maxVUs: 60, exec: "browse" };

export const options = {
  scenarios: {
    browse: browseScenario,
    staff: { executor: "constant-arrival-rate", rate: Math.max(1, Math.round(RATE / 5)), timeUnit: "1s", duration: PROFILE === "spike" ? "35s" : DURATION, preAllocatedVUs: 5, maxVUs: 20, exec: "staff" },
    reserve: { executor: "constant-arrival-rate", rate: 1, timeUnit: "1s", duration: PROFILE === "spike" ? "35s" : DURATION, preAllocatedVUs: 3, maxVUs: 10, exec: "reserve" },
  },
  thresholds: {
    "http_req_duration{scenario:browse}": ["p(95)<1000", "p(99)<2000"],
    "http_req_duration{scenario:staff}": ["p(95)<1000", "p(99)<2000"],
    "http_req_duration{scenario:reserve}": ["p(95)<1000", "p(99)<2000"],
    errors: ["rate<0.01"],
    // per operation, so a slow critical call cannot hide in a scenario's average (and so the exported summary carries each one)
    ...Object.fromEntries(["categories", "products", "product", "search", "pickup", "me", "admin-reservations", "admin-products", "admin-reports", "reserve", "lookup", "admin-find", "accept"]
      .map((n) => [`http_req_duration{name:${n}}`, ["p(95)<1000", "p(99)<2000"]])),
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const ok = (r, name) => { const good = check(r, { [`${name} 2xx`]: (x) => x.status >= 200 && x.status < 300 }); errors.add(!good); return good; };

export function browse() {
  const pick = Math.floor(Math.random() * 6);
  const paths = ["/api/v1/categories", "/api/v1/products?size=12", `/api/v1/products/${PRODUCT.slug}`, `/api/v1/products/search?q=${encodeURIComponent(PRODUCT.word)}`, "/api/v1/store/pickup", "/api/v1/store/payment-options"];
  const names = ["categories", "products", "product", "search", "pickup", "payment-options"];
  ok(http.get(`${API}${paths[pick]}`, { tags: { name: names[pick] } }), names[pick]);
}

export function staff() {
  const headers = { Authorization: `Bearer ${TOKEN}` };
  const pick = Math.floor(Math.random() * 4);
  const paths = ["/api/v1/me", "/api/v1/admin/reservations?size=20", "/api/v1/admin/products?size=20", "/api/v1/admin/reports/overview"];
  const names = ["me", "admin-reservations", "admin-products", "admin-reports"];
  ok(http.get(`${API}${paths[pick]}`, { headers, tags: { name: names[pick] } }), names[pick]);
}

export function reserve() {
  const json = { "Content-Type": "application/json" };
  const phone = `37${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  const body = JSON.stringify({ lines: [{ productId: PRODUCT.id, quantity: 1, currency: "HTG" }], contact: { firstName: "Charge", lastName: "Essai", dialCode: "+509", phone }, locale: "fr", acknowledgedTerms: true });
  const created = http.post(`${API}/api/v1/reservations`, body, { headers: { ...json, "Idempotency-Key": `k6-${__VU}-${__ITER}-${Date.now()}` }, tags: { name: "reserve" } });
  if (!ok(created, "reserve")) return;
  const reference = created.json("reference");
  ok(http.post(`${API}/api/v1/reservations/lookup`, JSON.stringify({ reference, phone }), { headers: json, tags: { name: "lookup" } }), "lookup");
  const staffHeaders = { Authorization: `Bearer ${TOKEN}` };
  const list = http.get(`${API}/api/v1/admin/reservations?q=${reference}&size=5`, { headers: staffHeaders, tags: { name: "admin-find" } });
  if (!ok(list, "admin-find")) return;
  const row = (list.json("items") ?? []).find((i) => i.reference === reference);
  if (!row) { errors.add(true); return; }
  ok(http.post(`${API}/api/v1/admin/reservations/${row.id}/accept`, null, { headers: staffHeaders, tags: { name: "accept" } }), "accept");
}
