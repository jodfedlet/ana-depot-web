#!/usr/bin/env node
/**
 * Runs testing/performance/baseline.js (k6) against the LOCAL stack and writes the MEASURED results (docs/testing/performance.md).
 *   API_URL SUPABASE_URL SUPABASE_PUBLIC_KEY STAFF_EMAIL STAFF_PASSWORD   (the stack's env; testing/run.mjs sets them)
 *   ANA_LOAD_OUT (report folder)  ANA_LOAD_RATE (browse req/s, default 20)  ANA_LOAD_DURATION (default 60s)  ANA_LOAD_PROFILE (baseline | spike | soak)
 *   K6_IMAGE (default grafana/k6:1.4.2, used when no `k6` binary is on PATH)  K6_DOCKER_API_HOST (the API host as seen from the container; default: host networking)
 * Exit: k6's own status (0 = every threshold met; 99 = a threshold failed), 2 = could not run.
 */
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.env.ANA_LOAD_OUT ?? "artifacts/testing/k6");
const API = (process.env.API_URL ?? "").replace(/\/+$/, "");
const { SUPABASE_URL: SB, SUPABASE_PUBLIC_KEY: KEY, STAFF_EMAIL: EMAIL, STAFF_PASSWORD: PW } = process.env;
fs.mkdirSync(OUT, { recursive: true });
const notRun = (why) => { console.log(`NOT RUN: ${why}`); fs.writeFileSync(path.join(OUT, "report.md"), `# k6 baseline\n\nNOT RUN: ${why}\n`); process.exit(2); };
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(API)) notRun(`API_URL '${API}' is not a local stack address: load is only generated against the local test stack`);
if (!(SB && KEY && EMAIL && PW)) notRun("the staff test identity variables are not set");

const tok = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: EMAIL, password: PW }) }).then((r) => r.json());
if (!tok.access_token) notRun("the staff test identity could not sign in");
const token = tok.access_token;
const call = async (method, p, body, idem) => {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(idem ? { "Idempotency-Key": crypto.randomUUID() } : {}) };
  // A pooled keep-alive connection idle during the whole k6 run may have been closed by the server ("other side closed"): one retry of the SAME request (same
  // Idempotency-Key) on a fresh connection. Only setup/cleanup calls go through here.
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(`${API}/api/v1${p}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, json: await r.json().catch(() => null) };
    } catch (e) { if (attempt >= 2) throw e; }
  }
};
await call("GET", "/me");
const tag = crypto.randomBytes(3).toString("hex");
const cat = await call("POST", "/admin/categories", { slug: `k6-${tag}`, name: { fr: `Charge ${tag}`, ht: `Chaj ${tag}` }, description: {}, active: true, displayOrder: 950, attributes: [] });
const prod = await call("POST", "/admin/products", { sku: `K6-${tag}`.toUpperCase(), categoryId: cat.json?.id, name: { fr: `Bassine charge ${tag}`, ht: `Basen chaj ${tag}` }, description: { fr: "Produit de mesure de charge.", ht: "Pwodwi pou mezi chaj." },
  brand: null, unit: "UNIT", status: "ACTIVE", prices: [{ currency: "HTG", retail: "500.00", sale: null, minOrderQuantity: 1, wholesaleEnabled: false, tiers: [], active: true }], variants: [], attributes: [] });
if (prod.status >= 300) notRun(`the load-test product could not be created (${prod.status})`);
await call("POST", "/admin/inventory", { productId: prod.json.id, tracked: true, initialOnHand: 100000 }, true);
const product = { id: prod.json.id, slug: prod.json.slug, word: "Bassine" };

const hasK6 = spawnSync("k6", ["version"], { stdio: "ignore" }).status === 0;
const env = { API_URL: API, ANA_LOAD_STAFF_TOKEN: token, ANA_LOAD_PRODUCT: JSON.stringify(product), ANA_LOAD_RATE: process.env.ANA_LOAD_RATE ?? "20", ANA_LOAD_DURATION: process.env.ANA_LOAD_DURATION ?? "60s", ANA_LOAD_PROFILE: process.env.ANA_LOAD_PROFILE ?? "baseline" };
let r;
if (hasK6) {
  r = spawnSync("k6", ["run", "--summary-export", path.join(OUT, "summary.json"), path.join(HERE, "baseline.js")], { stdio: "inherit", env: { ...process.env, ...env } });
} else {
  const containerApi = process.env.K6_DOCKER_API_HOST ? API.replace(/127\.0\.0\.1|localhost/, process.env.K6_DOCKER_API_HOST) : API;
  const args = ["run", "--rm", ...(process.env.K6_DOCKER_API_HOST ? [] : ["--network", "host"]), "-v", `${HERE}:/scripts:ro`, "-v", `${OUT}:/out`, "-u", `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`,
    ...Object.entries({ ...env, API_URL: containerApi }).flatMap(([k, v]) => ["-e", `${k}=${v}`]), process.env.K6_IMAGE ?? "grafana/k6:1.4.2", "run", "--summary-export", "/out/summary.json", "/scripts/baseline.js"];
  r = spawnSync("docker", args, { stdio: "inherit" });
}
// retire the run's data (reservations stay: the database is disposable and the ledger is append-only)
await call("PATCH", `/admin/products/${product.id}/status`, { status: "INACTIVE", reason: "end of load test" });
await call("PATCH", `/admin/categories/${cat.json.id}/active`, { active: false, reason: "end of load test" });

if (!fs.existsSync(path.join(OUT, "summary.json"))) notRun(`k6 produced no summary (exit ${r.status})`);
const s = JSON.parse(fs.readFileSync(path.join(OUT, "summary.json"), "utf8"));
const m = s.metrics;
const row = (name, key) => { const d = m[key]; return d ? `| ${name} | ${d.count ?? m[`http_reqs{scenario:${name}}`]?.count ?? "-"} | ${d.med?.toFixed(1)} | ${d["p(95)"]?.toFixed(1)} | ${d["p(99)"]?.toFixed(1)} | ${d.max?.toFixed(1)} |` : `| ${name} | no data | | | | |`; };
const report = [
  `# k6 ${env.ANA_LOAD_PROFILE} (measured)`, "",
  `Target: ${API} (local stack). Load: browse ${env.ANA_LOAD_RATE} req/s, staff ${Math.max(1, Math.round(Number(env.ANA_LOAD_RATE) / 5))} req/s, reserve cycle (reserve → lookup → staff find → accept) 1/s, for ${env.ANA_LOAD_DURATION}, profile ${env.ANA_LOAD_PROFILE}. Runner: ${hasK6 ? "k6 binary" : process.env.K6_IMAGE ?? "grafana/k6:1.4.2"}.`, "",
  `Result: **${r.status === 0 ? "every threshold met" : `thresholds NOT met (k6 exit ${r.status})`}**. Thresholds: p95 < 1000 ms, p99 < 2000 ms per scenario, errors < 1 %.`, "",
  "| Scenario / operation | | median ms | p95 ms | p99 ms | max ms |", "|---|---|---|---|---|---|",
  row("browse", "http_req_duration{scenario:browse}"), row("staff", "http_req_duration{scenario:staff}"), row("reserve", "http_req_duration{scenario:reserve}"),
  ...["categories", "products", "product", "search", "pickup", "me", "admin-reservations", "admin-products", "admin-reports", "reserve", "lookup", "admin-find", "accept"].map((n) => row(`· ${n}`, `http_req_duration{name:${n}}`)), "",
  `Requests: ${m.http_reqs?.count ?? "?"} (${m.http_reqs?.rate?.toFixed(1) ?? "?"}/s). Error rate: ${((m.errors?.value ?? m.errors?.rate ?? 0) * 100).toFixed(2)} %. Checks passed: ${m.checks?.passes ?? "?"}, failed: ${m.checks?.fails ?? "?"}.`, "",
  "One developer machine runs the API, PostgreSQL, Supabase, MinIO and the load generator together: these numbers are a regression baseline for this stack, not a production capacity claim.",
];
fs.writeFileSync(path.join(OUT, "report.md"), report.join("\n") + "\n");
console.log(report.join("\n"));
process.exit(r.status ?? 1);
