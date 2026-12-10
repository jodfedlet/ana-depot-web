#!/usr/bin/env node
/**
 * THE regression gate for routing, language, sign-in and administration access. One command, no CI service needed:
 *
 *   npm run test:regression                                   production build + real local Supabase, API, PostgreSQL and object storage; served like the Render
 *                                                             static site, and checked on a Render site with no rules and on Cloudflare's runtime too
 *   npm run test:regression -- --target local-dev             the Vite development server on the same local stack
 *   npm run test:regression -- --target url --url https://…   a preview deployment or the dev domain (read-only; add --api https://… for the API checks)
 *       accounts for a remote target: STAFF_EMAIL STAFF_PASSWORD [E2E_CUSTOMER_EMAIL E2E_CUSTOMER_PASSWORD] in the environment, never on the command line
 *   Options: --keep-stack (leave the local stack running)  --grep "<title>"  --project <name>
 *
 * It checks the prerequisites, installs the npm packages and Chromium when missing, builds, starts, runs, and writes artifacts/regression/<id>/
 * (summary.json, report.json, junit.xml, html/, traces and screenshots of failures, logs/).
 * Exit status: 0 everything passed; 1 a test failed; 2 nothing failed but something was NOT VERIFIED (skipped); 3 the prerequisites are not met.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = path.resolve(process.env.API_DIR ?? path.join(WEB, "../ana-depot-api"));
const STATE = path.resolve(process.env.E2E_STATE_DIR ?? path.join(WEB, ".e2e-state"));
const PORTS = { web: 3100, api: 8086, noRules: 3101, cloudflare: 3102 };

const argv = process.argv.slice(2);
const opt = (name, fallback = "") => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] ?? fallback : fallback; };
const target = opt("target", "local-prod");
const url = opt("url").replace(/\/+$/, "");
const apiUrl = opt("api").replace(/\/+$/, "");
const id = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const OUT = path.join(WEB, "artifacts/regression", id);
const LOGS = path.join(OUT, "logs");
const local = target !== "url";

const say = (m) => console.log(`[regression] ${m}`);
const stop = (m, code = 3) => { console.error(`[regression] ${m}`); process.exit(code); };
if (!["local-prod", "local-dev", "url"].includes(target)) stop(`unknown --target ${target}`);
if (!local && !/^https?:\/\//.test(url)) stop("--target url needs --url https://…");

const ok = (cmd, args, options = {}) => spawnSync(cmd, args, { stdio: "ignore", ...options }).status === 0;
function run(cmd, args, { env = {}, cwd = WEB, log } = {}) {
  const out = log ? fs.openSync(path.join(LOGS, log), "a") : "inherit";
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out] });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed${log ? `: see ${path.relative(WEB, path.join(LOGS, log))}` : ""}`);
}
const envOf = (...files) => {
  const r = spawnSync("bash", ["-c", `set -a; ${files.map((f) => `. "${f}"`).join("; ")}; env -0`], { encoding: "utf8", env: {} });
  return Object.fromEntries(r.stdout.split("\0").filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]).filter(([k]) => !["PWD", "SHLVL", "_", "OLDPWD"].includes(k)));
};

function prerequisites() {
  const missing = [];
  const need = (what, present, fix) => { if (!present) missing.push(`${what} — ${fix}`); };
  need(`Node.js ≥ 22.12 (found ${process.versions.node})`, process.versions.node.localeCompare("22.12.0", undefined, { numeric: true }) >= 0, "install Node 24");
  need("API repository", !local || fs.existsSync(path.join(API, "mvnw")), `clone ana-depot-api next to this repository, or set API_DIR`);
  if (local) {
    const java = spawnSync(process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, "bin/java") : "java", ["-version"], { encoding: "utf8" });
    need("Java 25", Number(/version "(\d+)/.exec(`${java.stderr}${java.stdout}`)?.[1] ?? 0) >= 25, "install a JDK 25 and set JAVA_HOME");
    need("Docker engine", ok("docker", ["info"]), "start Docker, OrbStack or Colima");
    need("Supabase CLI", ok(process.env.SUPABASE_BIN ?? "supabase", ["--version"]), "install it or set SUPABASE_BIN");
    need("python3 and curl", ok("python3", ["--version"]) && ok("curl", ["--version"]), "install python3 and curl");
  }
  if (missing.length) stop(`prerequisites not met:\n  ${missing.join("\n  ")}`);
  if (!fs.existsSync(path.join(WEB, "node_modules/.package-lock.json"))) { say("installing npm packages"); run("npm", ["ci"]); }
  const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(os.homedir(), process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright");
  if (!fs.existsSync(browsers) || !fs.readdirSync(browsers).some((d) => d.startsWith("chromium"))) { say("installing Chromium"); run("npx", ["playwright", "install", "chromium"]); }
}

const servers = [];
function serve(name, cmd, args) {
  const out = fs.openSync(path.join(LOGS, `serve-${name}.log`), "a");
  servers.push(spawn(cmd, args, { cwd: WEB, stdio: ["ignore", out, out], detached: true }));
}
async function waitFor(address) {
  for (let i = 0; i < 120; i++) {
    if (await fetch(address).then((r) => r.status < 500, () => false)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${address} did not start`);
}

/**
 * The local Auth server reads its configuration and e-mail templates when it starts (the templates are single-file mounts, which go stale when a file is
 * replaced, and GoTrue then silently sends its own default e-mail): restart it when it is older than any of them or holds another redirect allow-list.
 */
function supabaseUpToDate() {
  const found = spawnSync("docker", ["inspect", "supabase_auth_ana-depot", "--format", "{{.Created}}{{println}}{{range .Config.Env}}{{println .}}{{end}}"], { encoding: "utf8" });
  if (found.status !== 0) return;
  const dev = path.join(API, "dev", "supabase");
  const templates = path.join(dev, "templates");
  const files = [path.join(dev, "config.toml"), ...fs.readdirSync(templates).map((f) => path.join(templates, f))];
  const changed = Math.max(...files.map((f) => fs.statSync(f).mtimeMs));
  if (changed > Date.parse(found.stdout.split("\n")[0]) || !found.stdout.includes(`http://127.0.0.1:${PORTS.web}/auth/callback`)) {
    say("restarting the local Supabase stack (its configuration or e-mail templates are out of date; its data is kept)");
    run(process.env.SUPABASE_BIN ?? "supabase", ["stop", "--workdir", path.join(API, "dev")], { log: "supabase.log" });
  }
}

/** The tests must reach the servers THIS run starts: something already listening (a server left by an interrupted run) would be tested instead. */
async function requireFreePorts() {
  const busy = [];
  for (const port of Object.values(PORTS)) {
    if (await new Promise((resolve) => { const s = net.connect({ host: "127.0.0.1", port }); s.once("connect", () => { s.destroy(); resolve(true); }); s.once("error", () => resolve(false)); })) busy.push(port);
  }
  if (busy.length) stop(`port ${busy.join(", ")} already in use — stop the process listening there, then run again`);
}

async function localStack() {
  const jarDir = path.join(API, "target");
  const newest = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((m, e) => Math.max(m, e.isDirectory() ? newest(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).mtimeMs), 0);
  const jar = fs.existsSync(jarDir) && fs.readdirSync(jarDir).find((f) => /^ana-depot-api-.*\.jar$/.test(f));
  if (!jar || fs.statSync(path.join(jarDir, jar)).mtimeMs < newest(path.join(API, "src/main"))) { say("building the API"); run(path.join(API, "mvnw"), ["-B", "-ntp", "-DskipTests", "package"], { cwd: API, log: "api-build.log" }); }
  supabaseUpToDate();
  say("preparing local Supabase Auth");
  run("bash", ["e2e/stack/local-supabase.sh"], { env: { E2E_STATE_DIR: STATE, API_DIR: API }, log: "supabase.log" });
  const supabase = envOf(path.join(STATE, "local-supabase.env"));
  const env = { ...supabase, E2E_STATE_DIR: STATE, API_DIR: API, WEB_PORT: String(PORTS.web), API_PORT: String(PORTS.api), E2E_API_PORT: String(PORTS.api),
    E2E_WEB_SERVER: target === "local-dev" ? "dev" : "render", E2E_EXTRA_CORS_ORIGINS: `http://127.0.0.1:${PORTS.noRules},http://127.0.0.1:${PORTS.cloudflare}`,
    PRERENDER_CATALOG: "off", PWA_VERSION: "regression" };
  run("bash", ["e2e/stack/down.sh"], { env, log: "stack.log" });
  await requireFreePorts();
  say(target === "local-dev" ? "starting the API and the development server" : "building the production site and starting it with the API");
  run("bash", ["e2e/stack/up.sh"], { env, log: "stack.log" });
  const stack = { ...supabase, ...envOf(path.join(STATE, "env.sh")) };
  say("seeding the test store");
  run("python3", ["e2e/storefront/seed.py"], { env: stack, log: "seed.log" });
  const base = `http://127.0.0.1:${PORTS.web}`;
  let hosts = "";
  if (target === "local-prod") {
    serve("render-no-rules", "node", ["scripts/serve-static.mjs", "--port", String(PORTS.noRules)]);
    serve("cloudflare", "npx", ["wrangler", "dev", "--config", "wrangler.dev.jsonc", "--port", String(PORTS.cloudflare), "--ip", "127.0.0.1"]);
    await waitFor(`http://127.0.0.1:${PORTS.noRules}/`);
    await waitFor(`http://127.0.0.1:${PORTS.cloudflare}/`);
    hosts = `render=${base},render-no-rules=http://127.0.0.1:${PORTS.noRules},cloudflare=http://127.0.0.1:${PORTS.cloudflare}`;
  }
  return { ...stack, MAIL_URL: supabase.MAILPIT_URL, BASE_URL: base, HOSTS: hosts };
}

function summarize(status) {
  const file = path.join(OUT, "report.json");
  if (!fs.existsSync(file)) return { passed: 0, failed: status ? 1 : 0, skipped: 0, notVerified: [], failures: ["no report was written"] };
  const report = JSON.parse(fs.readFileSync(file, "utf8"));
  const tests = [];
  const walk = (suite, trail) => {
    for (const spec of suite.specs ?? []) for (const t of spec.tests) tests.push({ title: [...trail, spec.title].join(" › "), project: t.projectName, status: t.status, why: t.annotations?.find((a) => a.type === "skip")?.description ?? "" });
    for (const child of suite.suites ?? []) walk(child, [...trail, child.title]);
  };
  for (const s of report.suites ?? []) walk(s, [s.title]);
  const failed = tests.filter((t) => t.status === "unexpected" || t.status === "flaky");
  const skipped = tests.filter((t) => t.status === "skipped");
  return { passed: tests.filter((t) => t.status === "expected").length, failed: failed.length + (report.errors?.length ?? 0), skipped: skipped.length,
    notVerified: skipped.map((t) => `[${t.project}] ${t.title}${t.why ? ` — ${t.why}` : ""}`), failures: [...failed.map((t) => `[${t.project}] ${t.title}`), ...(report.errors ?? []).map((e) => e.message)] };
}

async function main() {
  fs.mkdirSync(LOGS, { recursive: true });
  prerequisites();
  let status = 1;
  try {
    const env = local ? await localStack() : { BASE_URL: url, API_URL: apiUrl };
    say("running the browser tests");
    const args = ["playwright", "test", "-c", "playwright.regression.config.ts", ...(opt("grep") ? ["--grep", opt("grep")] : []), ...(opt("project") ? ["--project", opt("project")] : [])];
    status = spawnSync("npx", args, { cwd: WEB, stdio: "inherit", env: { ...process.env, ...env, REGRESSION_TARGET: target, REGRESSION_OUT: OUT } }).status ?? 1;
  } catch (e) {
    console.error(`[regression] ${e.message}`);
  } finally {
    for (const s of servers) { try { process.kill(-s.pid, "SIGTERM"); } catch { /* gone */ } }
    if (local && !argv.includes("--keep-stack")) spawnSync("bash", ["e2e/stack/down.sh"], { cwd: WEB, stdio: "ignore", env: { ...process.env, E2E_STATE_DIR: STATE, WEB_PORT: String(PORTS.web), API_PORT: String(PORTS.api) } });
    // the saved sessions are credentials: they do not stay with the evidence
    fs.rmSync(path.join(OUT, "state"), { recursive: true, force: true });
  }
  const summary = { id, target, url: local ? undefined : url, ...summarize(status) };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  say(`${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} not verified — ${path.relative(WEB, OUT)}`);
  for (const f of summary.failures.slice(0, 40)) console.log(`  FAILED ${f.split("\n")[0]}`);
  process.exit(summary.failed || status !== 0 ? 1 : summary.skipped ? 2 : 0);
}
await main();
