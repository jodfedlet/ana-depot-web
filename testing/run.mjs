#!/usr/bin/env node
/**
 * ANA DÉPÔT LOCAL TEST RUNNER: one entry point for every suite, on a developer machine, with nothing hosted (docs/testing/local-setup.md).
 * GitHub Actions call the same npm scripts; nothing here depends on CI.
 *
 *   node testing/run.mjs <group> [--suite id[,id]] [--browser firefox|webkit] [--update-snapshots] [--keep-stack] [--id <execution-id>]
 *       groups: pr unit integration api contract e2e accessibility visual performance security security-active smoke full-regression
 *   node testing/run.mjs validate            prerequisites for every phase, without starting anything
 *   node testing/run.mjs setup               installs what is missing and can be installed (npm ci, Playwright browsers, the API jar, scanner images)
 *   node testing/run.mjs up | down | reset | status    the disposable local stack on its own (for manual work or a single suite)
 *   node testing/run.mjs logs [api|web|supabase]       the last lines of a stack log
 *   node testing/run.mjs report [execution-id]         the summary of an execution (default: the latest)
 *   node testing/run.mjs clean [--keep N]               deletes executions under artifacts/testing except the N newest (default 5) and any in progress
 *
 * Every run gets an execution id; ALL its evidence goes to artifacts/testing/<id>/ (browser api integration unit contract accessibility visual performance security
 * logs summary). Two runs never share a folder and a runner never deletes another runner's files. Runs that start servers take a lock, because the ports are fixed.
 *
 * Exit status: 0 every selected suite passed; 1 a suite failed; 2 nothing failed but a required suite could not run (missing prerequisite: NOT RUN, never "passed");
 * 3 the prerequisites of the run are not met (nothing was started).
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SUITES } from "./suites.mjs";

const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API_DIR = path.resolve(process.env.API_DIR ?? path.join(WEB_DIR, "../ana-depot-api"));
const ART_ROOT = path.join(WEB_DIR, "artifacts/testing");
const STATE = path.resolve(process.env.E2E_STATE_DIR ?? path.join(WEB_DIR, ".e2e-state"));   // stack state (mode-600 env files): never under artifacts, never uploaded
const LOCK = path.join(STATE, "runner.lock.json");
const PORTS = { web: 3100, api: 8086, ciWeb: 4173, pwaProxy: 3198, stub: 54399, pg: 55432, minio: 59000, mailpitSmtp: 54325, mailpitHttp: 54326, fakeStripe: 9199 };
const GROUPS = ["pr", "unit", "integration", "api", "contract", "e2e", "accessibility", "visual", "performance", "security", "security-active", "smoke", "full-regression"];
const PHASE_ORDER = ["static", "api", "ci-build", "stub", "stub-oauth", "unavailable", "stack", "stack-smtp", "stack-mfa", "stack-fake-stripe", "stack-api-stub"];
const STACK_PHASES = PHASE_ORDER.filter((p) => p.startsWith("stack"));

// ------------------------------------------------------------------------------------------------ small utilities
const argv = process.argv.slice(2);
const command = argv[0] && !argv[0].startsWith("--") ? argv[0] : "help";
const opt = (name, fallback = null) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true) : fallback; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));   // used ONLY as the polling interval of waitFor (a condition), never as a wait for an outcome
const now = () => new Date().toISOString();
const log = (...a) => console.log(...a);
const exists = (p) => fs.existsSync(p);
const which = (bin) => spawnSync(process.platform === "win32" ? "where" : "which", [bin], { encoding: "utf8" }).status === 0;
const portBusy = (port) => new Promise((resolve) => { const s = net.connect({ host: "127.0.0.1", port }); s.once("connect", () => { s.destroy(); resolve(true); }); s.once("error", () => resolve(false)); });
async function waitFor(fn, { timeoutMs, intervalMs = 500, what }) {
  const end = Date.now() + timeoutMs;
  for (;;) { try { if (await fn()) return true; } catch { /* not yet */ } if (Date.now() > end) throw new Error(`timed out after ${Math.round(timeoutMs / 1000)} s waiting for ${what}`); await sleep(intervalMs); }
}
const httpOk = async (url) => { const r = await fetch(url, { redirect: "manual" }).catch(() => null); return !!r && r.status >= 200 && r.status < 400; };
const javaBin = () => (process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, "bin/java") : "java");
const mvnw = path.join(API_DIR, process.platform === "win32" ? "mvnw.cmd" : "mvnw");
const supabaseBin = () => process.env.SUPABASE_BIN ?? "supabase";
const readEnvFiles = (...files) => {
  const present = files.filter(exists);
  if (!present.length) return {};
  const r = spawnSync("bash", ["-c", `set -a; ${present.map((f) => `. "${f}"`).join("; ")}; env -0`], { encoding: "utf8", env: {} });
  return Object.fromEntries(r.stdout.split("\0").filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]).filter(([k]) => !["PWD", "SHLVL", "_", "OLDPWD"].includes(k)));
};

// ------------------------------------------------------------------------------------------------ processes this runner starts (and only those are stopped)
const started = [];
function startDetached(name, cmd, args, { env = {}, cwd = WEB_DIR, logFile }) {
  const out = fs.openSync(logFile, "a");
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out], detached: true });
  started.push({ name, child });
  return child;
}
async function stopStarted(name) {
  for (const s of started.filter((x) => !name || x.name === name)) {
    if (s.child.exitCode === null) {
      try { process.kill(-s.child.pid, "SIGTERM"); } catch { /* already gone */ }
      await waitFor(async () => s.child.exitCode !== null || s.child.signalCode !== null, { timeoutMs: 10000, intervalMs: 200, what: `${s.name} to stop` }).catch(() => { try { process.kill(-s.child.pid, "SIGKILL"); } catch { /* gone */ } });
    }
    started.splice(started.indexOf(s), 1);
  }
}
function runSync(cmd, args, { env = {}, cwd = WEB_DIR, logFile, timeoutMs = 30 * 60000 } = {}) {
  const out = logFile ? fs.openSync(logFile, "a") : "inherit";
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out], timeout: timeoutMs });
  return r.status ?? 1;
}
function runSuiteProcess(cmd, args, { env, cwd, logFile, timeoutMs }) {
  return new Promise((resolve) => {
    const out = fs.openSync(logFile, "a");
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out], detached: true });
    const timer = setTimeout(() => { fs.appendFileSync(logFile, `\n[runner] timeout after ${timeoutMs / 60000} min: stopping the suite\n`); try { process.kill(-child.pid, "SIGKILL"); } catch { /* gone */ } }, timeoutMs);
    child.on("exit", (code, signal) => { clearTimeout(timer); resolve(code ?? (signal ? 124 : 1)); });
  });
}

// ------------------------------------------------------------------------------------------------ prerequisites
async function prerequisites(phases) {
  const checks = [];
  const add = (name, ok, fix) => checks.push({ name, ok: !!ok, fix });
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  add(`Node.js ≥ 24 (found ${process.versions.node})`, nodeMajor >= 24, "install Node 24 (see .nvmrc / package.json engines)");
  add("npm dependencies installed (node_modules)", exists(path.join(WEB_DIR, "node_modules/.package-lock.json")), "npm ci");
  const needsBrowser = phases.some((p) => !["static", "api"].includes(p));
  if (needsBrowser) {
    const base = process.env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(os.homedir(), process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright");
    add("Playwright Chromium installed", exists(base) && fs.readdirSync(base).some((d) => d.startsWith("chromium-")), "npx playwright install chromium");
  }
  if (phases.some((p) => p === "api" || p.startsWith("stack"))) {
    const j = spawnSync(javaBin(), ["-version"], { encoding: "utf8" });
    const m = /version "(\d+)/.exec(`${j.stderr}${j.stdout}`);
    add(`Java 25 (found ${m ? m[1] : "none"})`, m && Number(m[1]) >= 25, "install a JDK 25 and set JAVA_HOME");
    add(`API repository at ${API_DIR}`, exists(mvnw), "clone ana-depot-api next to this repository, or set API_DIR");
  }
  if (phases.some((p) => p === "api" || p.startsWith("stack"))) {
    add("Docker-compatible engine reachable (docker info)", spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0, "start Docker Engine, Colima, OrbStack, Podman (docker CLI) or Docker Desktop");
  }
  if (phases.some((p) => p.startsWith("stack"))) {
    add("Supabase CLI (SUPABASE_BIN or supabase on PATH)", which(supabaseBin()) || exists(supabaseBin()), "install the Supabase CLI 2.67+ (https://supabase.com/docs/guides/local-development/cli/getting-started)");
    add("python3 and curl (used by the stack scripts)", which("python3") && which("curl"), "install python3 and curl");
  }
  const portsNeeded = [];
  if (phases.includes("ci-build")) portsNeeded.push(PORTS.ciWeb);
  if (phases.some((p) => ["stub", "stub-oauth", "unavailable"].includes(p))) portsNeeded.push(PORTS.web, PORTS.stub);
  if (phases.some((p) => p.startsWith("stack"))) portsNeeded.push(PORTS.web, PORTS.api, PORTS.pg, PORTS.minio, PORTS.pwaProxy);
  if (phases.includes("stack-smtp")) portsNeeded.push(PORTS.mailpitSmtp, PORTS.mailpitHttp);
  if (phases.includes("stack-fake-stripe")) portsNeeded.push(PORTS.fakeStripe);
  for (const p of [...new Set(portsNeeded)]) add(`port ${p} free`, !(await portBusy(p)), `stop what listens on 127.0.0.1:${p} (this runner never stops a process it did not start)`);
  return checks;
}

// ------------------------------------------------------------------------------------------------ the environments ("phases")
const CI_BUILD = { VITE_API_BASE_URL: "https://api.ci.invalid", VITE_SUPABASE_URL: "https://ci0000000000000000000.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ci_placeholder_000000", VITE_SITE_URL: "https://shop.ci.invalid", PRERENDER_CATALOG: "off" };
const STUB_BUILD = { VITE_SUPABASE_URL: `http://127.0.0.1:${PORTS.stub}`, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_stubstubstubstub1234", VITE_ALLOW_LOOPBACK_HTTP_API: "true", VITE_API_BASE_URL: `http://127.0.0.1:${PORTS.stub}`, VITE_SITE_URL: `http://127.0.0.1:${PORTS.web}`, PRERENDER_CATALOG: "off" };
const UNAVAILABLE_BUILD = { VITE_ALLOW_LOOPBACK_HTTP_API: "true", VITE_API_BASE_URL: `http://127.0.0.1:${PORTS.api}`, VITE_SITE_URL: `http://127.0.0.1:${PORTS.web}`, PRERENDER_CATALOG: "off" };

async function buildWeb(ctx, name, env) {
  const file = path.join(ctx.logs, `build-${name}.log`);
  const clean = Object.fromEntries(Object.keys(process.env).filter((k) => k.startsWith("VITE_")).map((k) => [k, ""]));
  if (runSync("npm", ["run", "build"], { env: { ...clean, ...env }, logFile: file, timeoutMs: 15 * 60000 }) !== 0) throw new Error(`the web build (${name}) failed: see ${path.relative(WEB_DIR, file)}`);
}
async function serveWeb(ctx, name, port) {
  startDetached(`web-${port}`, "npx", ["wrangler", "dev", "--config", "wrangler.dev.jsonc", "--port", String(port), "--ip", "127.0.0.1"], { logFile: path.join(ctx.logs, `serve-${name}.log`) });
  await waitFor(() => httpOk(`http://127.0.0.1:${port}/fr`), { timeoutMs: 120000, what: `the ${name} build on :${port}` });
}
async function startStubSupabase(ctx) {
  startDetached("stub-supabase", "node", ["e2e/stub-supabase/stub.mjs"], { logFile: path.join(ctx.logs, "stub-supabase.log") });
  await waitFor(() => portBusy(PORTS.stub), { timeoutMs: 20000, what: "the stub Supabase" });
}
const stackScript = (ctx, script, env = {}) => runSync("bash", [path.join(WEB_DIR, "e2e/stack", script)], { env: { E2E_STATE_DIR: STATE, API_DIR, ...ctx.stackEnv, ...env }, logFile: path.join(ctx.logs, "stack.log"), timeoutMs: 20 * 60000 });
const truncateRateLimits = () => spawnSync("docker", ["exec", "ana-e2e-pg", "psql", "-U", "postgres", "-d", "ana", "-q", "-c", "truncate rate_limit_counters"], { stdio: "ignore" });
async function restartApi(ctx, overrides) {
  const file = path.join(STATE, "api.override.env");
  if (overrides) fs.writeFileSync(file, Object.entries(overrides).map(([k, v]) => `export ${k}='${String(v).replace(/'/g, "'\\''")}'`).join("\n") + "\n", { mode: 0o600 });
  else fs.rmSync(file, { force: true });
  if (stackScript(ctx, "restart-api.sh", { E2E_API_PORT: String(PORTS.api), PATH: process.env.PATH }) !== 0) throw new Error("the API did not restart (see logs/stack.log and logs/api.log)");
}
function apiJarIsCurrent() {
  const jar = exists(path.join(API_DIR, "target")) && fs.readdirSync(path.join(API_DIR, "target")).find((f) => /^ana-depot-api-.*\.jar$/.test(f) && !f.includes("original"));
  if (!jar) return false;
  const built = fs.statSync(path.join(API_DIR, "target", jar)).mtimeMs;
  const newest = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((m, e) => Math.max(m, e.isDirectory() ? newest(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).mtimeMs), 0);
  return Math.max(newest(path.join(API_DIR, "src/main")), fs.statSync(path.join(API_DIR, "pom.xml")).mtimeMs) <= built;
}

const PHASES = {
  static: {},
  api: {},
  "ci-build": {
    async setup(ctx) { await buildWeb(ctx, "ci", CI_BUILD); await serveWeb(ctx, "ci", PORTS.ciWeb); ctx.ciWeb = `http://127.0.0.1:${PORTS.ciWeb}`; },
    async teardown() { await stopStarted(`web-${PORTS.ciWeb}`); },
  },
  stub: {
    async setup(ctx) { await buildWeb(ctx, "stub", STUB_BUILD); await startStubSupabase(ctx); await serveWeb(ctx, "stub", PORTS.web); ctx.web = `http://127.0.0.1:${PORTS.web}`; },
    async teardown() { await stopStarted(`web-${PORTS.web}`); await stopStarted("stub-supabase"); },
  },
  "stub-oauth": {
    async setup(ctx) { await buildWeb(ctx, "stub-oauth", { ...STUB_BUILD, VITE_AUTH_OAUTH_PROVIDERS: "github, nope ,Google" }); await startStubSupabase(ctx); await serveWeb(ctx, "stub-oauth", PORTS.web); ctx.web = `http://127.0.0.1:${PORTS.web}`; },
    async teardown() { await stopStarted(`web-${PORTS.web}`); await stopStarted("stub-supabase"); },
  },
  unavailable: {
    async setup(ctx) { await buildWeb(ctx, "unavailable", UNAVAILABLE_BUILD); await serveWeb(ctx, "unavailable", PORTS.web); ctx.web = `http://127.0.0.1:${PORTS.web}`; },
    async teardown() { await stopStarted(`web-${PORTS.web}`); },
  },
  stack: {
    async setup(ctx) {
      fs.mkdirSync(STATE, { recursive: true });
      if (!apiJarIsCurrent()) {
        log("  building the API jar (sources are newer than the jar, or there is none)");
        if (runSync(mvnw, ["-B", "-ntp", "-DskipTests", "package"], { cwd: API_DIR, logFile: path.join(ctx.logs, "api-build.log") }) !== 0) throw new Error("the API jar did not build: see logs/api-build.log");
      }
      if (runSync("bash", [path.join(WEB_DIR, "e2e/stack/local-supabase.sh")], { env: { E2E_STATE_DIR: STATE, API_DIR }, logFile: path.join(ctx.logs, "local-supabase.log") }) !== 0) throw new Error("local Supabase could not be prepared: see logs/local-supabase.log");
      const sb = readEnvFiles(path.join(STATE, "local-supabase.env"));
      ctx.stackEnv = { ...sb, WEB_PORT: String(PORTS.web), API_PORT: String(PORTS.api), E2E_API_PORT: String(PORTS.api), PRERENDER_CATALOG: "required", PWA_VERSION: "v1" };
      stackScript(ctx, "down.sh");
      if (stackScript(ctx, "up.sh") !== 0) throw new Error("the stack did not start: see logs/stack.log");
      ctx.stackUp = true;
      ctx.env = { ...sb, ...readEnvFiles(path.join(STATE, "env.sh")), MAIL_URL: sb.MAILPIT_URL ?? sb.MAIL_URL, E2E_STATE_DIR: STATE, E2E_API_PORT: String(PORTS.api) };
      ctx.web = ctx.env.WEB_URL;
      // The deterministic seed of the test store, through the staff API (idempotent: the acceptance runner calls it again and it is then a no-op).
      if (runSync("python3", [path.join(WEB_DIR, "e2e/storefront/seed.py")], { env: ctx.env, logFile: path.join(ctx.logs, "seed.log"), timeoutMs: 5 * 60000 }) !== 0) throw new Error("the test store could not be seeded: see logs/seed.log");
      log("  seeded the test store through the staff API");
    },
    async teardown() { /* the stack stays up for its variants; stopped once at the end (finally) */ },
  },
  "stack-smtp": {
    async setup(ctx) {
      spawnSync("docker", ["rm", "-f", "ana-e2e-mailpit"], { stdio: "ignore" });
      const r = spawnSync("docker", ["run", "-d", "--name", "ana-e2e-mailpit", "-p", `127.0.0.1:${PORTS.mailpitSmtp}:1025`, "-p", `127.0.0.1:${PORTS.mailpitHttp}:8025`, process.env.MAILPIT_IMAGE ?? "public.ecr.aws/supabase/mailpit:v1.22.3"], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`the test Mailpit container did not start: ${r.stderr.trim()}`);
      await waitFor(() => httpOk(`http://127.0.0.1:${PORTS.mailpitHttp}/api/v1/messages`), { timeoutMs: 30000, what: "the test Mailpit" });
      await restartApi(ctx, { ANA_MAIL_MODE: "smtp", ANA_MAIL_SMTP_HOST: "127.0.0.1", ANA_MAIL_SMTP_PORT: PORTS.mailpitSmtp, ANA_MAIL_SMTP_AUTH: "false", ANA_MAIL_SMTP_STARTTLS: "false",
        ANA_MAIL_FROM_ADDRESS: "no-reply@ana-depot.test", ANA_MAIL_MAX_ATTEMPTS: 3, ANA_MAIL_INITIAL_BACKOFF: "PT3S", ANA_MAIL_POLL_INTERVAL: "PT2S" });
    },
    async teardown(ctx) { spawnSync("docker", ["rm", "-f", "ana-e2e-mailpit"], { stdio: "ignore" }); await restartApi(ctx, null); },
  },
  "stack-mfa": {
    async setup(ctx) { await restartApi(ctx, { ANA_STAFF_REQUIRE_MFA: "true" }); },
    async teardown(ctx) { await restartApi(ctx, null); },
  },
  "stack-fake-stripe": {
    async setup(ctx) {
      const secret = `whsec_local_fake_${crypto.randomBytes(12).toString("hex")}`;
      startDetached("fake-stripe", "node", [path.join(API_DIR, "dev/fake-stripe.mjs")], { logFile: path.join(ctx.logs, "fake-stripe.log"),
        env: { FAKE_STRIPE_PORT: String(PORTS.fakeStripe), FAKE_STRIPE_WEBHOOK_URL: `http://127.0.0.1:${PORTS.api}/api/v1/webhooks/stripe`, FAKE_STRIPE_WEBHOOK_SECRET: secret } });
      await waitFor(() => portBusy(PORTS.fakeStripe), { timeoutMs: 20000, what: "the local fake Stripe" });
      await restartApi(ctx, { ANA_STRIPE_ENABLED: "true", STRIPE_SECRET_KEY: "sk_test_local_fake_only", STRIPE_WEBHOOK_SECRET: secret, ANA_STRIPE_ENABLED_CURRENCIES: "HTG,USD",
        ANA_STRIPE_RETURN_BASE_URL: ctx.web, ANA_STRIPE_API_BASE: `http://127.0.0.1:${PORTS.fakeStripe}` });
      // the storefront must accept the fake hosted page as a checkout origin: rebuild with it and serve that build in place of the stack's
      stackScript(ctx, "down-web.sh");
      await buildWeb(ctx, "fake-stripe", { VITE_SUPABASE_URL: ctx.env.SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: ctx.env.SUPABASE_PUBLIC_KEY, VITE_API_BASE_URL: ctx.env.API_URL, VITE_ALLOW_LOOPBACK_HTTP_API: "true",
        VITE_SITE_URL: ctx.web, VITE_ASSET_ORIGINS: `http://127.0.0.1:${PORTS.minio}`, VITE_CHECKOUT_TEST_ORIGIN: `http://127.0.0.1:${PORTS.fakeStripe}`, PRERENDER_CATALOG: "off", PWA_VERSION: "v1" });
      await serveWeb(ctx, "fake-stripe", PORTS.web);
    },
    async teardown(ctx) { await stopStarted("fake-stripe"); await restartApi(ctx, null); },
  },
  "stack-api-stub": {
    async setup(ctx) {
      const pid = Number(fs.readFileSync(path.join(STATE, "api.pid"), "utf8"));
      try { process.kill(pid, "SIGTERM"); } catch { /* gone */ }
      await waitFor(async () => !(await portBusy(PORTS.api)), { timeoutMs: 60000, what: "the API to release its port" });
      startDetached("stub-api", "node", ["e2e/real-supabase/stub-api.mjs"], { logFile: path.join(ctx.logs, "stub-api.log") });
      await waitFor(() => httpOk(`http://127.0.0.1:${PORTS.api}/__calls`), { timeoutMs: 20000, what: "the stub API" });
    },
    async teardown() { await stopStarted("stub-api"); },
  },
};

// ------------------------------------------------------------------------------------------------ a run
function newExecution() {
  const id = typeof opt("id") === "string" ? opt("id") : `${now().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}-${crypto.randomBytes(2).toString("hex")}`;
  const root = path.join(ART_ROOT, id);
  if (exists(root)) throw new Error(`execution ${id} already exists: an execution folder is never reused`);
  for (const d of ["browser", "api", "integration", "unit", "contract", "accessibility", "visual", "performance", "security", "logs", "summary"]) fs.mkdirSync(path.join(root, d), { recursive: true });
  return { id, root, logs: path.join(root, "logs"), dir: (rel) => { const p = path.join(root, rel); fs.mkdirSync(path.extname(p) ? path.dirname(p) : p, { recursive: true }); return p; } };
}
function takeLock(ex) {
  fs.mkdirSync(STATE, { recursive: true });
  if (exists(LOCK)) {
    const held = JSON.parse(fs.readFileSync(LOCK, "utf8"));
    let alive = false; try { process.kill(held.pid, 0); alive = true; } catch { /* stale */ }
    if (alive) throw new Error(`another run (${held.id}, pid ${held.pid}) is using the local ports; wait for it or stop it`);
  }
  fs.writeFileSync(LOCK, JSON.stringify({ id: ex.id, pid: process.pid, since: now() }));
}
const releaseLock = (ex) => { try { if (JSON.parse(fs.readFileSync(LOCK, "utf8")).id === ex.id) fs.rmSync(LOCK); } catch { /* none */ } };

function select(group) {
  const only = typeof opt("suite") === "string" ? opt("suite").split(",") : null;
  let list = SUITES.filter((s) => (only ? only.includes(s.id) : s.groups.includes(group)));
  if (only) { const unknown = only.filter((id) => !SUITES.some((s) => s.id === id)); if (unknown.length) throw new Error(`unknown suite(s): ${unknown.join(", ")} (node testing/run.mjs list)`); }
  return list.sort((a, b) => PHASE_ORDER.indexOf(a.phase) - PHASE_ORDER.indexOf(b.phase));
}

/** Plain byte copy (fs.cpSync fails with EACCES on some shared/virtualized mounts because it also copies modes and times). */
function copyTree(src, dest) {
  if (fs.statSync(src).isDirectory()) { fs.mkdirSync(dest, { recursive: true }); for (const e of fs.readdirSync(src)) copyTree(path.join(src, e), path.join(dest, e)); }
  else { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, fs.readFileSync(src)); }
}
/** Copies a suite's own reports into the execution folder. A copy problem is recorded in the suite's log; it never aborts the run. */
function collect(ctx, suite, logFile) {
  for (const [from, to] of suite.collect ?? []) {
    const src = path.isAbsolute(from) ? from : path.join(suite.cwd ? suite.cwd(ctx) : WEB_DIR, from);
    try { if (exists(src)) copyTree(src, path.join(ctx.root, to)); } catch (e) { fs.appendFileSync(logFile, `\n[runner] note: could not copy ${from} into the artifacts: ${e.message}\n`); }
  }
}
const summaryLine = (file) => {
  // eslint-disable-next-line no-control-regex -- strips terminal colour codes from suite logs
  const lines = fs.readFileSync(file, "utf8").replace(/\x1b\[[0-9;]*m/g, "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("[runner]"));
  return [...lines].reverse().find((l) => /(passed|failed|ACCEPTED|BUILD SUCCESS|BUILD FAILURE|Tests run:|PASS|FAIL|gate|NOT RUN)/.test(l))?.slice(0, 200) ?? lines.at(-1)?.slice(0, 200) ?? "";
};

async function runGroup(group) {
  if (!GROUPS.includes(group)) throw new Error(`unknown group '${group}'. Groups: ${GROUPS.join(", ")}`);
  const suites = select(group);
  // a group without a registered suite (e.g. security-active before the optional ZAP/k6 tooling is adopted) is an error, never an empty "pass"
  if (suites.length === 0) throw new Error(`group '${group}' has no suite registered in testing/suites.mjs (optional suites: docs/testing/local-setup.md section 7)`);
  const phases = [...new Set(suites.map((s) => s.phase))];
  const ex = newExecution();
  const ctx = { ...ex, apiDir: API_DIR, mvnw, state: STATE, env: {}, stackEnv: {}, browsers: typeof opt("browser") === "string" ? opt("browser").split(",") : [], updateSnapshots: !!opt("update-snapshots") };
  fs.writeFileSync(path.join(ART_ROOT, "latest"), ex.id);
  const startedAt = now();
  const results = [];
  log(`\nAna Dépôt tests: ${group}   execution ${ex.id}\nartifacts: ${path.relative(WEB_DIR, ex.root)}\nsuites: ${suites.map((s) => s.id).join(", ")}\n`);

  const checks = await prerequisites(phases);
  fs.writeFileSync(path.join(ex.root, "summary/prerequisites.json"), JSON.stringify(checks, null, 2));
  const failed = checks.filter((c) => !c.ok);
  for (const c of checks) log(`  ${c.ok ? "ok " : "MISSING"}  ${c.name}${c.ok ? "" : `   -> ${c.fix}`}`);
  if (failed.length) {
    for (const s of suites) results.push({ id: s.id, title: s.title, category: s.category, phase: s.phase, status: "NOT RUN", reason: `prerequisites missing: ${failed.map((c) => c.name).join("; ")}`, seconds: 0 });
    return finish(ex, group, startedAt, results, 3);
  }
  const serving = phases.some((p) => !["static", "api"].includes(p));
  if (serving) takeLock(ex);
  const stop = async () => { await stopStarted(); if (ctx.stackUp && !opt("keep-stack")) { stackScript(ctx, "down.sh"); ctx.stackUp = false; } };
  const onSignal = async () => { log("\ninterrupted: stopping what this run started"); await stop(); releaseLock(ex); process.exit(130); };
  process.once("SIGINT", onSignal); process.once("SIGTERM", onSignal);
  try {
    let stackFailed = null;
    for (const phase of PHASE_ORDER.filter((p) => phases.includes(p))) {
      const inPhase = suites.filter((s) => s.phase === phase);
      log(`\n== ${phase}`);
      // every stack variant runs on the one disposable stack; it is started on first need (also when only a variant's suite was selected)
      let setupError = null;
      if (STACK_PHASES.includes(phase)) {
        if (stackFailed) setupError = stackFailed;
        else if (!ctx.stackUp) await PHASES.stack.setup(ctx).catch((e) => { setupError = stackFailed = e.message; });
      }
      if (!setupError && phase !== "stack" && PHASES[phase].setup) await PHASES[phase].setup(ctx).catch((e) => { setupError = e.message; });
      for (const s of inPhase) {
        const missing = (s.needs ?? []).filter((k) => !(process.env[k] ?? ctx.env[k]));
        if (setupError || missing.length) {
          const reason = setupError ? `environment '${phase}' could not be prepared: ${setupError}` : `needs ${missing.join(", ")} (not set on this machine)`;
          results.push({ id: s.id, title: s.title, category: s.category, phase, status: "NOT RUN", optional: !!s.optional, reason, seconds: 0 });
          log(`  NOT RUN  ${s.id}  (${reason})`);
          continue;
        }
        if (phase.startsWith("stack")) truncateRateLimits();
        const logFile = path.join(ex.logs, `${s.id}.log`);
        fs.writeFileSync(logFile, `[runner] ${s.id} — ${s.title}\n[runner] started ${now()}\n`);
        const t0 = Date.now();
        const [cmd, ...args] = s.cmd(ctx);
        const code = await runSuiteProcess(cmd, args, { cwd: s.cwd ? s.cwd(ctx) : WEB_DIR, logFile, timeoutMs: (s.timeoutMin ?? 30) * 60000,
          env: { ...ctx.env, ...(s.env ? s.env(ctx) : {}), E2E_EXECUTION_ID: ex.id, FORCE_COLOR: "0" } });
        collect(ctx, s, logFile);
        const status = code === 0 ? "PASS" : code === 2 && /NOT RUN|BLOCKED|not run/i.test(fs.readFileSync(logFile, "utf8").slice(-4000)) ? "NOT RUN" : "FAIL";
        const r = { id: s.id, title: s.title, category: s.category, phase, status, optional: !!s.optional, exitCode: code, seconds: Math.round((Date.now() - t0) / 1000), log: path.relative(ex.root, logFile), summary: summaryLine(logFile) };
        results.push(r);
        log(`  ${status.padEnd(7)}  ${s.id.padEnd(18)} ${String(r.seconds).padStart(5)} s   ${r.summary}`);
      }
      // teardowns are idempotent and also undo a half-done setup (a started container, an API override); the base stack is stopped once, at the end
      if (PHASES[phase].teardown && !(STACK_PHASES.includes(phase) && stackFailed)) await PHASES[phase].teardown(ctx).catch((e) => log(`  note: teardown of '${phase}' reported: ${e.message}`));
    }
  } finally {
    for (const f of ["api.log", "web.log", "web-build.log"]) if (exists(path.join(STATE, f))) fs.copyFileSync(path.join(STATE, f), path.join(ex.logs, `stack-${f}`));
    await stop();
    if (serving) releaseLock(ex);
  }
  const fail = results.some((r) => r.status === "FAIL");
  const notRun = results.some((r) => r.status === "NOT RUN" && !r.optional);
  return finish(ex, group, startedAt, results, fail ? 1 : notRun ? 2 : 0);
}

function finish(ex, group, startedAt, results, exitCode) {
  const totals = Object.fromEntries(["PASS", "FAIL", "NOT RUN"].map((k) => [k, results.filter((r) => r.status === k).length]));
  const verdict = exitCode === 0 ? "PASSED" : exitCode === 1 ? "FAILED" : exitCode === 2 ? "INCOMPLETE (a required suite could not run)" : "NOT STARTED (prerequisites missing)";
  const summary = { executionId: ex.id, command: group, argv: process.argv.slice(2), startedAt, finishedAt: now(), host: { platform: process.platform, arch: process.arch, node: process.version }, verdict, exitCode, totals, suites: results };
  fs.writeFileSync(path.join(ex.root, "summary/summary.json"), JSON.stringify(summary, null, 2));
  const md = [`# Test run ${ex.id} — ${group}`, "", `**${verdict}**: ${totals.PASS} passed, ${totals.FAIL} failed, ${totals["NOT RUN"]} not run. ${startedAt} → ${summary.finishedAt}.`, "",
    "| Suite | Result | Time | Detail |", "|---|---|---|---|",
    ...results.map((r) => `| \`${r.id}\` ${r.title} | ${r.status}${r.optional ? " (optional)" : ""} | ${r.seconds} s | ${(r.reason ?? r.summary ?? "").replace(/\|/g, "\\|")}${r.log ? ` ([log](../${r.log}))` : ""} |`), "",
    "NOT RUN means the suite did not execute; it is never counted as passed. Evidence: the folders next to this one (browser, api, integration, unit, contract, accessibility, visual, performance, security, logs)."];
  fs.writeFileSync(path.join(ex.root, "summary/summary.md"), md.join("\n") + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join("\n") + "\n");
  log(`\n${"=".repeat(100)}\n${verdict}   ${totals.PASS} passed · ${totals.FAIL} failed · ${totals["NOT RUN"]} not run      execution ${ex.id}`);
  for (const r of results.filter((x) => x.status !== "PASS")) log(`  ${r.status.padEnd(7)} ${r.id}: ${r.reason ?? r.summary}`);
  log(`summary: ${path.relative(WEB_DIR, path.join(ex.root, "summary/summary.md"))}`);
  return exitCode;
}

// ------------------------------------------------------------------------------------------------ stack management commands (manual use)
async function stackCommand(cmd) {
  const ctx = { logs: path.join(STATE, "logs"), stackEnv: {} };
  fs.mkdirSync(ctx.logs, { recursive: true });
  const sb = readEnvFiles(path.join(STATE, "local-supabase.env"));
  ctx.stackEnv = { ...sb, WEB_PORT: String(PORTS.web), API_PORT: String(PORTS.api), E2E_API_PORT: String(PORTS.api), PRERENDER_CATALOG: "required", PWA_VERSION: "v1" };
  if (cmd === "down") { stackScript(ctx, "down.sh"); return 0; }
  if (cmd === "up" || cmd === "reset") {
    const checks = await prerequisites(cmd === "reset" ? [] : ["stack"]);
    const missing = checks.filter((c) => !c.ok); for (const c of missing) log(`MISSING  ${c.name}   -> ${c.fix}`);
    if (cmd === "reset") stackScript(ctx, "down.sh"); else if (missing.length) return 3;
    const fake = { logs: ctx.logs, stackEnv: {}, env: {} };
    await PHASES.stack.setup(fake);
    log(`stack ready: web ${fake.env.WEB_URL}, API ${fake.env.API_URL}. Suite variables: source ${path.join(STATE, "env.sh")} and ${path.join(STATE, "local-supabase.env")}`);
    return 0;
  }
  if (cmd === "status") {
    for (const [name, port] of Object.entries(PORTS)) log(`${name.padEnd(12)} 127.0.0.1:${port}  ${(await portBusy(port)) ? "listening" : "-"}`);
    log(`api health   ${(await httpOk(`http://127.0.0.1:${PORTS.api}/actuator/health`)) ? "UP" : "down"}`);
    log(`lock         ${exists(LOCK) ? fs.readFileSync(LOCK, "utf8") : "none"}`);
    return 0;
  }
}

// ------------------------------------------------------------------------------------------------ entry point
const main = async () => {
  switch (command) {
    case "list":
      for (const s of SUITES) log(`${s.id.padEnd(20)} ${s.phase.padEnd(18)} ${s.groups.join(",").padEnd(36)} ${s.title}`);
      return 0;
    case "validate": {
      const checks = await prerequisites(PHASE_ORDER);
      for (const c of checks) log(`${c.ok ? "ok     " : "MISSING"}  ${c.name}${c.ok ? "" : `   -> ${c.fix}`}`);
      log(checks.every((c) => c.ok) ? "\nevery prerequisite is met" : "\nsome prerequisites are missing (see above)");
      return checks.every((c) => c.ok) ? 0 : 3;
    }
    case "setup": {
      if (!exists(path.join(WEB_DIR, "node_modules/.package-lock.json"))) runSync("npm", ["ci"]);
      runSync("npx", ["playwright", "install", "chromium", ...(typeof opt("browser") === "string" ? opt("browser").split(",") : [])]);
      if (exists(mvnw)) runSync(mvnw, ["-B", "-ntp", "-DskipTests", "package"], { cwd: API_DIR });
      for (const image of ["postgres:17-alpine", "bitnamilegacy/minio:2025.7.23-debian-12-r3", "grafana/k6:1.4.2", "ghcr.io/zaproxy/zaproxy:stable"]) runSync("docker", ["pull", image]);
      return runGroupValidate();
    }
    case "up": case "down": case "reset": case "status": return stackCommand(command);
    case "logs": {
      const which_ = argv[1] ?? "api";
      const file = which_ === "supabase" ? path.join(STATE, "local-supabase.env") : path.join(STATE, `${which_}.log`);
      if (which_ === "supabase") { spawnSync(supabaseBin(), ["status", "--workdir", path.join(API_DIR, "dev")], { stdio: "inherit" }); return 0; }
      if (!exists(file)) { log(`no ${file}`); return 1; }
      log(fs.readFileSync(file, "utf8").split("\n").slice(-Number(opt("lines", 200))).join("\n"));
      return 0;
    }
    case "report": {
      const id = argv[1] && !argv[1].startsWith("--") ? argv[1] : exists(path.join(ART_ROOT, "latest")) ? fs.readFileSync(path.join(ART_ROOT, "latest"), "utf8").trim() : null;
      const file = id && path.join(ART_ROOT, id, "summary/summary.md");
      if (!file || !exists(file)) { log("no execution found under artifacts/testing (run a test command first)"); return 1; }
      log(fs.readFileSync(file, "utf8"));
      return JSON.parse(fs.readFileSync(path.join(ART_ROOT, id, "summary/summary.json"), "utf8")).exitCode;
    }
    case "clean": {
      const keep = Number(opt("keep", 5));
      if (!exists(ART_ROOT)) return 0;
      const held = exists(LOCK) ? JSON.parse(fs.readFileSync(LOCK, "utf8")).id : null;
      const runs = fs.readdirSync(ART_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory() && exists(path.join(ART_ROOT, d.name, "summary"))).map((d) => d.name).sort().reverse();
      for (const id of runs.slice(keep)) if (id !== held) { fs.rmSync(path.join(ART_ROOT, id), { recursive: true, force: true }); log(`removed artifacts/testing/${id}`); }
      return 0;
    }
    case "help":
      log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]);
      return 0;
    default:
      return runGroup(command);
  }
};
async function runGroupValidate() { const c = await prerequisites(PHASE_ORDER); for (const x of c) log(`${x.ok ? "ok     " : "MISSING"}  ${x.name}`); return c.every((x) => x.ok) ? 0 : 3; }

main().then((code) => process.exit(code ?? 0), (e) => { console.error(`runner error: ${e.message}`); process.exit(3); });
