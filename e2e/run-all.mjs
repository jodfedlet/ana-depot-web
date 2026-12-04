#!/usr/bin/env node
/**
 * Chromium ACCEPTANCE run: `npm run test:e2e:chromium`.
 *
 * Validates the environment first (hosted Supabase test project, frontend, API, isolated test data: e2e/config.mjs), then runs each suite whose prerequisites exist, and writes
 * a report computed from what the suites actually recorded. A suite that CANNOT run because configuration is missing is reported BLOCKED with the exact variables it needs: it is never
 * counted as a pass, and the run exits non-zero. Nothing falls back to a mocked or local identity provider.
 *
 * Between suites it clears the API's rate-limit counters (the suites test the limits themselves), and afterwards removes the test identities it created in the hosted project
 * (server-side key, only identities created during this run, never the staff account). Secrets are never printed or written to the report.
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describeE2e, withApplicationConfig } from "./config.mjs";

const dotEnv = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const env = withApplicationConfig(process.env, dotEnv);
const d = describeE2e(env);
const ARTIFACTS = path.resolve(env.E2E_ARTIFACTS_DIR ?? "e2e/artifacts");
const REPORT_DIR = path.resolve(env.E2E_REPORT_DIR ?? "e2e/report");
const runStart = Date.now();
fs.rmSync(ARTIFACTS, { recursive: true, force: true });
for (const dir of ["results", "logs", "traces", "failures"]) fs.mkdirSync(path.join(ARTIFACTS, dir), { recursive: true });
fs.mkdirSync(REPORT_DIR, { recursive: true });

const banner = () => {
  console.log("E2E environment");
  for (const [k, v] of Object.entries(d.environment)) console.log(`  ${k.padEnd(36)} ${v}`);
  if (d.problems.length) { console.log("configuration problems"); d.problems.forEach((p) => console.log(`  - ${p}`)); }
};
banner();
if (d.problems.length) { console.error("Refusing to run with an invalid configuration."); process.exit(2); }

const SUITES = [
  { id: "public-surface", area: "security", title: "Public surface: pages fr/ht, legal content, headers, API exposure, hostile input, tracking protection, keyboard, recovery", file: "e2e/storefront/public-surface.mjs", needs: "publicSurface", env: { E2E_PUBLIC_ONLY: "1" } },
  { id: "customer-journey", area: "customer", title: "Customer: account, profile, discovery, cart, reservation, tracking, lifecycle with staff actions, guest limits, idempotency, inventory", file: "e2e/storefront/run.mjs", needs: "customerAccountJourney" },
  { id: "customer-cancellation", area: "customer", title: "Customer cancellation and inventory release", file: "e2e/storefront/cancel.mjs", needs: "staffJourneys" },
  { id: "admin-management", area: "admin", title: "Admin/staff: access, dashboard, categories, products with images, inventory, reservations, customers, store settings", file: "e2e/admin/run.mjs", needs: "staffJourneys" },
  { id: "role-matrix", area: "rbac", title: "Role matrix: owner, manager, staff, customer, anonymous (UI and API)", file: "e2e/admin/roles.mjs", needs: "rolesAndIsolation" },
  { id: "payment-messaging", area: "customer", title: "Payment-at-pickup messaging in every state", file: "e2e/storefront/payment-messaging.mjs", needs: "staffJourneys" },
  { id: "manual-payments", area: "customer", title: "MonCash and NatCash: configuration, receipt, review, rejection, resubmission, access and notifications", file: "e2e/storefront/manual-payments.mjs", needs: "staffJourneys" },
  { id: "accessibility", area: "regression", title: "Accessibility (axe, WCAG 2.2 AA) on storefront, account, auth and admin", file: "e2e/a11y/run.mjs", needs: "staffJourneys" },
];

function resetRateLimits() {
  if (!env.E2E_DB_CONTAINER) return;
  try { execFileSync("docker", ["exec", env.E2E_DB_CONTAINER, "psql", "-U", "postgres", "-d", "ana", "-q", "-c", "truncate rate_limit_counters"], { stdio: "ignore" }); } catch { /* the suite will report 429s if it matters */ }
}

function runNode(file, extraEnv, logFile, timeoutMs = 30 * 60 * 1000) {
  return new Promise((resolve) => {
    const out = fs.createWriteStream(logFile);
    const child = spawn("node", [file], { env: { ...process.env, ...env, ...extraEnv, E2E_ARTIFACTS_DIR: ARTIFACTS }, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (b) => out.write(b));
    child.stderr.on("data", (b) => out.write(b));
    child.on("close", (code) => { clearTimeout(timer); out.end(); resolve(code ?? 1); });
  });
}

const rows = [];
let seeded = null;
if (d.capabilities.staffJourneys) {
  console.log("\nseeding the dedicated test store through the staff API ...");
  try { execFileSync("python3", ["e2e/storefront/seed.py"], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] }); seeded = true; } catch (e) { seeded = false; console.error(String(e.stderr ?? e.message).slice(0, 600)); }
}

for (const suite of SUITES) {
  const row = { ...suite, status: "", passed: 0, failed: 0, skipped: 0, blocked: 0, failures: [], skips: [], blockedJourneys: [], needs: [] };
  if (!d.capabilities[suite.needs]) {
    row.status = "BLOCKED";
    row.needs = d.blocked.filter((b) => b.scenario).flatMap((b) => b.needs);
    row.needs = [...new Set(row.needs)];
  } else if (suite.needs !== "publicSurface" && seeded === false) {
    row.status = "FAIL"; row.failures.push({ name: "the seed of the test store failed (see the console output above)", detail: "" });
  } else {
    resetRateLimits();
    process.stdout.write(`\nrunning ${suite.id} ... `);
    const file = path.join(ARTIFACTS, "results", `${path.basename(suite.file, ".mjs")}.json`);
    fs.rmSync(file, { force: true }); // several suites are named run.mjs: a suite that records nothing must never be reported with another one's numbers
    const code = await runNode(suite.file, suite.env ?? {}, path.join(ARTIFACTS, "logs", `${suite.id}.log`));
    if (fs.existsSync(file)) Object.assign(row, JSON.parse(fs.readFileSync(file, "utf8")), { id: suite.id, title: suite.title, file: suite.file, needs: [] });
    else { row.failed = 1; row.failures.push({ name: `${suite.id}: the suite ended (exit ${code}) without recording results`, detail: "see its log" }); }
    row.status = row.failed > 0 || (code !== 0 && row.failed === 0 && row.passed === 0) ? "FAIL" : row.blocked > 0 ? "BLOCKED" : row.skipped > 0 ? "SKIPPED" : "PASS";
    console.log(`${row.status} (${row.passed} passed, ${row.failed} failed, ${row.skipped} skipped, ${row.blocked} blocked)`);
  }
  rows.push(row);
}
resetRateLimits();

// ---- remove the identities this run created in the hosted test project (server-side key; only identities created during this run; never the staff account)
let cleanup = "not needed (no privileged key)";
if (env.E2E_SUPABASE_SECRET_KEY && d.capabilities.rolesAndIsolation) {
  try {
    const headers = { apikey: env.E2E_SUPABASE_SECRET_KEY, Authorization: `Bearer ${env.E2E_SUPABASE_SECRET_KEY}` };
    const prefix = (env.E2E_CUSTOMER_EMAIL_TEMPLATE ?? "").split("{run}")[0];
    let removed = 0;
    for (let page = 1; page <= 10; page++) {
      const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users?per_page=200&page=${page}`, { headers });
      const body = await res.json();
      const users = body.users ?? [];
      for (const u of users) {
        const created = Date.parse(u.created_at);
        const mine = created >= runStart - 60_000 && u.email && u.email.toLowerCase() !== (env.STAFF_EMAIL ?? "").toLowerCase() && (/@example\.test$/i.test(u.email) || (prefix && u.email.startsWith(prefix.split("@")[0])));
        if (mine && (await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${u.id}`, { method: "DELETE", headers })).ok) removed++;
      }
      if (users.length < 200) break;
    }
    cleanup = `removed ${removed} test identities created during this run`;
  } catch (e) { cleanup = `FAILED (${String(e.message).slice(0, 80)}): remove the run's e2e identities from the hosted test project by hand`; }
}

// ---- report
const sum = (k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
const executed = rows.filter((r) => r.status !== "BLOCKED" || r.passed + r.failed > 0);
const totals = { suites: rows.length, executedSuites: executed.length, blockedSuites: rows.filter((r) => r.status === "BLOCKED" && r.passed + r.failed === 0).length, passed: sum("passed"), failed: sum("failed"), skipped: sum("skipped"), blocked: sum("blocked") };
const verdictOf = (ids) => {
  const rs = rows.filter((r) => ids.includes(r.id));
  if (rs.some((r) => r.failed > 0 || r.status === "FAIL")) return "FAIL";
  if (rs.some((r) => r.status === "BLOCKED" || r.blocked > 0)) return "BLOCKED";
  if (rs.some((r) => r.skipped > 0)) return "SKIPPED PARTS";
  return rs.length && rs.every((r) => r.status === "PASS") ? "PASS" : "NOT RUN";
};
const journeys = [
  ["Customer account-to-completed-purchase journey", verdictOf(["customer-journey", "customer-cancellation"])],
  ["Admin/staff ecommerce management journey", verdictOf(["admin-management"])],
  ["Role-based access matrix", verdictOf(["role-matrix"])],
  ["Security regression (public surface, hostile input, tracking, headers)", verdictOf(["public-surface"])],
  ["Accessibility and payment-at-pickup messaging", verdictOf(["accessibility", "payment-messaging"])],
  ["MonCash and NatCash manual payment", verdictOf(["manual-payments"])],
];
const accepted = totals.failed === 0 && totals.blocked === 0 && totals.skipped === 0 && rows.every((r) => r.status === "PASS");

const md = [];
md.push("# Chromium acceptance report", "", `Generated ${new Date().toISOString()} by \`npm run test:e2e:chromium\`. Computed from the results the suites recorded in this run; nothing here is carried over from an earlier run.`, "");
md.push("## Environment", "", "| | |", "|---|---|");
for (const [k, v] of Object.entries(d.environment)) md.push(`| ${k} | ${String(v).replaceAll("|", "/")} |`);
md.push(`| identities cleanup | ${cleanup} |`, "");
md.push("## Result", "", accepted ? "**ACCEPTED**: every suite ran and passed, nothing was skipped or blocked." : "**NOT ACCEPTED**: " + [totals.failed ? `${totals.failed} failed check(s)` : "", totals.blocked || totals.blockedSuites ? `${totals.blockedSuites} suite(s) and ${totals.blocked} journey(s) BLOCKED by missing configuration` : "", totals.skipped ? `${totals.skipped} skipped` : ""].filter(Boolean).join("; ") + ".", "");
md.push("| Chromium checks (assertions) | Count |", "|---|---|", `| Executed | ${totals.passed + totals.failed} |`, `| Passed | ${totals.passed} |`, `| Failed | ${totals.failed} |`, `| Skipped | ${totals.skipped} |`, `| Blocked journeys inside executed suites | ${totals.blocked} |`, `| Suites not run (blocked by configuration) | ${totals.blockedSuites} of ${totals.suites} |`, "");
md.push("## Journeys", "", "| Journey | Verdict |", "|---|---|", ...journeys.map(([n, v]) => `| ${n} | **${v}** |`), "");
md.push("## Suites", "", "| Suite | Status | Passed | Failed | Skipped | Blocked | Needs |", "|---|---|---|---|---|---|---|");
for (const r of rows) md.push(`| ${r.id}: ${r.title.replaceAll("|", "/")} | ${r.status} | ${r.passed} | ${r.failed} | ${r.skipped} | ${r.blocked} | ${(r.needs ?? []).join(", ")} |`);
md.push("");
const failures = rows.flatMap((r) => (r.failures ?? []).map((f) => ({ suite: r.id, ...f })));
if (failures.length) { md.push("## Failures", "", ...failures.slice(0, 60).map((f) => `- **${f.suite}**: ${f.name}${f.detail ? ` _(${f.detail.replaceAll("\n", " ")})_` : ""}`), "", `Screenshots: \`${path.relative(process.cwd(), path.join(ARTIFACTS, "failures"))}\`, traces: \`${path.relative(process.cwd(), path.join(ARTIFACTS, "traces"))}\` (open with \`npx playwright show-trace\`), logs: \`${path.relative(process.cwd(), path.join(ARTIFACTS, "logs"))}\`.`, ""); }
const blockedList = [...d.blocked.map((b) => ({ scenario: b.scenario, needs: b.needs })), ...rows.flatMap((r) => (r.blockedJourneys ?? []).map((b) => ({ scenario: `${r.id}: ${b.name}`, needs: [b.needs] })))];
if (blockedList.length) { md.push("## Blocked by missing configuration (not run, not passed)", "", ...blockedList.map((b) => `- ${b.scenario}\n  - needs: ${b.needs.join(", ")}`), ""); }
const skipList = rows.flatMap((r) => (r.skips ?? []).map((s) => `${r.id}: ${s}`));
if (skipList.length) md.push("## Skipped", "", ...skipList.map((s) => `- ${s}`), "");
md.push("## Not covered by this run, whatever its result", "", "- Hosted webhook delivery: the hosted project cannot call a locally running API. The webhook endpoint is exercised by direct, authenticated requests; delivery from the hosted project and its Vault/trigger setup are not.", "- Real e-mail delivery of the hosted project's sign-up e-mails is exercised only when a test inbox is configured; the API's own customer e-mails are captured as files, not sent.", "- Cloudflare R2, Stripe (disabled), TLS/HSTS, a production-like reverse proxy, load and penetration testing.", "");
fs.writeFileSync(path.join(REPORT_DIR, "chromium-acceptance.md"), md.join("\n"));
fs.writeFileSync(path.join(REPORT_DIR, "chromium-acceptance.json"), JSON.stringify({ generatedAt: new Date().toISOString(), environment: d.environment, cleanup, totals, journeys, accepted, suites: rows.map(({ id, status, passed, failed, skipped, blocked, needs }) => ({ id, status, passed, failed, skipped, blocked, needs })) }, null, 2));

console.log(`\n${accepted ? "ACCEPTED" : "NOT ACCEPTED"}: ${totals.passed} passed, ${totals.failed} failed, ${totals.skipped} skipped, ${totals.blocked} blocked journeys, ${totals.blockedSuites}/${totals.suites} suites not run`);
for (const [n, v] of journeys) console.log(`  ${v.padEnd(14)} ${n}`);
console.log(`report: ${path.relative(process.cwd(), path.join(REPORT_DIR, "chromium-acceptance.md"))}`);
process.exit(accepted ? 0 : 1);
