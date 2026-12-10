/**
 * Shared helpers for the browser suites. They drive the real application: the real Spring Boot API on a dedicated local database, the HOSTED Supabase Auth project named by
 * SUPABASE_URL (a dedicated test project, see e2e/config.mjs and scripts/e2e-target-guard.mjs) and an S3-compatible store (MinIO) standing in for object storage.
 * Not a test of real Cloudflare R2, of Stripe, or of hosted webhook delivery.
 */
import fs from "node:fs";
import os from "node:os";
import pathMod from "node:path";
import { chromium } from "playwright-core";
import { settle as settleOne, settleAll as settleEvery, until as untilCondition } from "../support/wait.mjs";

import { TargetRefused, assertDedicatedTestTarget, assertLocalUrls, assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";

// E2E_PUBLIC_ONLY=1: suites that only READ the public storefront and public API (no identity, no data written). They still require explicitly named, local web and API targets.
export const PUBLIC_ONLY = process.env.E2E_PUBLIC_ONLY === "1";

// These suites CREATE users, reservations, payments and stock movements. They run only against a target the guard can positively identify as a dedicated local test target:
// every URL explicit (no default ports), the target confirmed (E2E_TARGET_CONFIRM = API_URL), loopback, and a store that is fresh or carries the seed's own name.
try { if (PUBLIC_ONLY) { assertLocalWeb(); assertLocalUrls(process.env, ["API_URL"]); } else await assertDedicatedTestTarget({ needWeb: true }); } catch (e) {
  console.error(e instanceof TargetRefused ? `${e.message}\n(see scripts/e2e-target-guard.mjs and e2e/storefront/README.md)` : String(e));
  process.exit(2);
}
export const env = {
  WEB: process.env.WEB_URL,
  API: process.env.API_URL,
  SB: process.env.SUPABASE_URL,
  KEY: process.env.SUPABASE_PUBLIC_KEY,
  MAIL: process.env.MAIL_URL,                                  // only for the optional Mailpit inbox provider (a local mail catcher); the hosted project needs E2E_INBOX_COMMAND
  /** SERVER-SIDE ONLY: creates and removes dedicated test identities and assigns trusted roles through the Auth admin API. Never sent to a browser. */
  SK: process.env.E2E_SUPABASE_SECRET_KEY,
  STAFF_EMAIL: process.env.STAFF_EMAIL,
  STAFF_PASSWORD: process.env.STAFF_PASSWORD,
  /** Public base URL product images are served from (R2's public domain in production; the local stack's MinIO bucket, written to env.sh by e2e/stack/up.sh). */
  ASSET_BASE: (process.env.E2E_ASSET_BASE_URL ?? "").replace(/\/+$/, ""),
  SHOTS: process.env.SHOTS_DIR ?? "e2e/storefront/screenshots",
};
if (!PUBLIC_ONLY && (!env.KEY || !env.STAFF_EMAIL || !env.STAFF_PASSWORD)) {
  console.error("Set SUPABASE_PUBLIC_KEY (the hosted test project's publishable key) and STAFF_EMAIL / STAFF_PASSWORD (a dedicated staff account of that project). Run `node e2e/preflight.mjs` to see what is missing.");
  process.exit(2);
}
fs.mkdirSync(env.SHOTS, { recursive: true });

export const results = [];
export const skipped = [];
const ARTIFACTS = process.env.E2E_ARTIFACTS_DIR ?? "e2e/artifacts";
// E2E_SUITE_ID (set by run-all.mjs): several suites are named run.mjs (storefront, admin, pwa), and their result files used to overwrite each other.
const SUITE = process.env.E2E_SUITE_ID || (process.argv[1] ?? "suite").replace(/^.*[\\/]/, "").replace(/\.mjs$/, "");
const livePages = new Set();
const liveContexts = new Set();
let lastPage = null;
const failureShots = [];
const tmpTraces = [];
export const check = (name, ok, extra = "") => {
  results.push({ ok: !!ok, name, extra });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== "" ? `  [${String(extra).replace(/\s+/g, " ").slice(0, 200)}]` : ""}`);
  if (!ok && lastPage && !lastPage.isClosed()) {
    // a screenshot of the page the failing check was looking at, taken at the moment of failure
    const file = `${process.env.E2E_FAILURES_DIR ?? `${ARTIFACTS}/failures`}/${SUITE}-${failureShots.length + 1}.png`;
    fs.mkdirSync(pathMod.dirname(file), { recursive: true });
    failureShots.push(lastPage.screenshot({ path: file, fullPage: true }).then(() => file).catch(() => null));
  }
};
// "SKIP ..." lines printed by a suite are counted: the final report lists them, and the acceptance run refuses skipped critical journeys
const realLog = console.log.bind(console);
console.log = (...args) => { if (typeof args[0] === "string" && /^SKIP\b/.test(args[0])) skipped.push(args[0]); realLog(...args); };
export const section = (title) => console.log(`\n== ${title}`);

/** A journey that CANNOT run because configuration is missing. It is reported as BLOCKED and fails the acceptance run: it is never counted as a pass and never silently dropped. */
export const blocked = [];
export const blockedJourney = (name, needs) => { blocked.push({ name, needs }); console.log(`BLOCKED  ${name}  [needs: ${needs}]`); };
/** Condition-based waits only (e2e/support/wait.mjs): there is no fixed-delay helper. `until` polls a condition with a bound. */
export const until = untilCondition;
function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = (process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${os.homedir()}/.cache/ms-playwright`);
  const dir = fs.readdirSync(base).find((d) => d.startsWith("chromium-"));
  return `${base}/${dir}/${process.arch === "arm64" ? "chrome-linux-arm64" : "chrome-linux64"}/chrome`;
}
/** Chromium is HEADLESS by default (CI). E2E_HEADED=1 opens a visible window so you can watch; E2E_SLOWMO=<ms> pauses between actions (for example 400). */
export const launch = () => chromium.launch({ executablePath: chromiumPath(), args: ["--no-sandbox", ...(process.env.E2E_HEADED === "1" ? ["--start-maximized"] : [])], headless: process.env.E2E_HEADED !== "1", slowMo: Number(process.env.E2E_SLOWMO ?? 0) || 0 });

export const pageErrors = [];
/** Browser diagnostics for the audit: console errors/warnings, failed requests and HTTP >= 400 answers, with secrets removed (no query values, no tokens). */
const browserLog = [];
const redact = (t) => String(t).replace(/([?&#](access_token|refresh_token|code|token_hash|token|apikey|api_key|key|password)=)[^&\s"']+/gi, "$1<redacted>").replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/g, "$1<redacted>").replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, "<jwt>").replace(/sb_(publishable|secret)_[A-Za-z0-9_-]+/g, "sb_$1_<redacted>");
const note = (type, text, url) => browserLog.push({ at: new Date().toISOString(), type, text: redact(text).slice(0, 400), url: redact(url ?? "") });
export async function newPage(browser, { width = 1280, height = 900, serviceWorkers = "allow" } = {}) {
  // `serviceWorkers: "block"` for tests that FAKE network answers with `page.route`: the app's service worker (PWA) would otherwise fetch from the API itself, out of the route's sight
  const ctx = await browser.newContext({ locale: "fr-FR", viewport: { width, height }, serviceWorkers });
  await ctx.tracing.start({ screenshots: true, snapshots: true }).catch(() => {});
  liveContexts.add(ctx);
  // a context that is closed by the suite loses its trace unless it is saved at that moment: save every trace to a temporary file on close; the exit hook keeps them only when something failed
  const realClose = ctx.close.bind(ctx);
  ctx.close = async (...args) => {
    try { const f = `${ARTIFACTS}/.trace-tmp/${SUITE}-${tmpTraces.length + 1}.zip`; fs.mkdirSync(pathMod.dirname(f), { recursive: true }); await ctx.tracing.stop({ path: f }); tmpTraces.push(f); liveContexts.delete(ctx); } catch { /* already stopped */ }
    return realClose(...args);
  };
  ctx.on("close", () => { /* a closed context keeps its trace chunk only when something failed (see flushArtifacts) */ });
  const page = await ctx.newPage();
  livePages.add(page);
  lastPage = page;
  page.on("framenavigated", () => { lastPage = page; });
  page.on("load", () => { lastPage = page; });
  page.on("pageerror", (e) => pageErrors.push(`pageerror ${page.url()}: ${e.message}`));
  page.on("pageerror", (e) => note("pageerror", e.message, page.url()));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") note(`console.${m.type()}`, m.text(), page.url()); });
  page.on("requestfailed", (r) => { if (!/_next\/static|favicon|\/sw\.js|webpack|_vercel/.test(r.url())) note("requestfailed", `${r.method()} ${r.url()} ${r.failure()?.errorText ?? ""}`, page.url()); });
  page.on("response", (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) note("http", `${r.status()} ${r.request().method()} ${r.url()}`, page.url()); });
  page.on("console", (m) => {
    if (m.type() === "warning" && /\[i18n\]/.test(m.text())) pageErrors.push(`i18n ${page.url()}: ${m.text().slice(0, 160)}`);
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) pageErrors.push(`console ${page.url()}: ${m.text().slice(0, 160)}`);
  });
  return { ctx, page };
}
/** A page in a given language: the language is a choice (`?lang=`, saved by the app and removed from the address), never part of the path. */
export const inLanguage = (path, lang) => `${env.WEB}${path || "/"}${path.includes("?") ? "&" : "?"}lang=${lang}`;
export const bodyText = (page) => page.locator("body").innerText().then((t) => t.replace(/[  ]/g, " "));
export const shot = (page, name) => { const file = `${env.SHOTS}/${name}.png`; fs.mkdirSync(pathMod.dirname(file), { recursive: true }); return page.screenshot({ path: file, fullPage: true }); };
export const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
/** Waits until the page finished what the last action started (load, network idle, no loading placeholder, DOM quiet). No fixed delay. */
export const settle = (page) => settleOne(page);
/** The same for every open page of the suite: after an action whose effect shows up elsewhere (another window, the API). */
export const settleAll = () => settleEvery([...livePages]);

// ------------- staff API (real, with a real Supabase staff token) -------------
let staffToken = null;
export async function staff() {
  if (!staffToken) {
    const r = await fetch(`${env.SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: env.STAFF_EMAIL, password: env.STAFF_PASSWORD }) });
    staffToken = (await r.json()).access_token;
  }
  return staffToken;
}
export async function admin(method, path, body, headers = {}) {
  const r = await fetch(`${env.API}/api/v1${path}`, { method, headers: { Authorization: `Bearer ${await staff()}`, "Content-Type": "application/json", Accept: "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: r.status, body: json };
}
export const key = () => ({ "Idempotency-Key": crypto.randomUUID() });
export const publicApi = async (path) => (await fetch(`${env.API}/api/v1${path}`)).json();

export async function productBySlug(slug) { return publicApi(`/products/${slug}`); }
export async function adminProduct(id) { return (await admin("GET", `/admin/products/${id}`)).body; }
export async function stockOf(productId) { return (await adminProduct(productId)).stock; }

// ------------- test inbox for the sign-up e-mail of the HOSTED project -------------
// Provider-neutral: E2E_INBOX_COMMAND is an executable the operator supplies (any mailbox: a dedicated test domain, a mail-testing service...). It is called as
//   <command> <address> <sinceEpochMs> <subjectFragment>
// and must print the verification link (a bare URL, or JSON {"link": "..."}) as soon as the message exists, or exit non-zero. Nothing about the mailbox is stored here.
// E2E_CUSTOMER_EMAIL_TEMPLATE (must contain {run} and "e2e") is where the addresses come from, so real customers' addresses are never used.
const stamp = process.env.E2E_RUN_ID || `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
export const hasInbox = !!(process.env.E2E_INBOX_COMMAND && process.env.E2E_CUSTOMER_EMAIL_TEMPLATE) || !!env.MAIL;
/** A unique customer address: from the dedicated test-address template when there is one, otherwise a non-deliverable @example.test address (identities created through the Auth admin API only). */
export const newCustomerEmail = (tag) => (process.env.E2E_CUSTOMER_EMAIL_TEMPLATE && process.env.E2E_INBOX_COMMAND ? process.env.E2E_CUSTOMER_EMAIL_TEMPLATE.replace("{run}", `${tag}-${stamp}`) : `${tag}-${stamp}@example.test`);

async function linkFromCommand(to, subjectPart, after) {
  const { execFile } = await import("node:child_process");
  // The command may carry its own arguments ("node e2e/stack/mailpit-inbox.mjs"): split on whitespace and run WITHOUT a shell (execFile of the whole string was ENOENT,
  // so the verification e-mail was never found although it had arrived). No shell, so nothing in the address or subject is interpreted.
  const [program, ...preset] = process.env.E2E_INBOX_COMMAND.trim().split(/\s+/);
  return new Promise((resolve) => execFile(program, [...preset, to, String(after), subjectPart], { timeout: 30000 }, (err, stdout) => {
    if (err) return resolve(null);
    const text = String(stdout).trim();
    let link = null;
    try { link = JSON.parse(text).link ?? null; } catch { link = text.match(/https?:\/\/\S+/)?.[0] ?? null; }
    resolve(link ? { link, HTML: `<a href="${link.replace(/&/g, "&amp;")}">verify</a>` } : null);
  }));
}

export async function mailFor(to, subjectPart, after = 0, tries = 40) {
  if (process.env.E2E_INBOX_COMMAND) {
    return until(() => linkFromCommand(to, subjectPart, after), { timeout: tries * 1000, interval: 500 });
  }
  if (!env.MAIL) return null;   // no inbox configured: callers report the journey as BLOCKED
  return until(async () => {
    const list = await (await fetch(`${env.MAIL}/api/v1/messages`)).json();
    const m = list.messages.find((x) => x.To.some((a) => a.Address === to) && x.Subject.includes(subjectPart) && new Date(x.Created).getTime() >= after);
    return m ? (await fetch(`${env.MAIL}/api/v1/message/${m.ID}`)).json() : null;
  }, { timeout: tries * 500, interval: 300 });
}
export const linkOf = (mail) => mail.link ?? mail.HTML.match(/href="([^"]*)"/)[1].replace(/&amp;/g, "&");

/** A French-formatted amount as the UI prints it ("1 500,00 HTG"), tolerant of NBSP. */
export const money = (major, cur) => `${new Intl.NumberFormat("fr-HT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(major).replace(/[  ]/g, " ")} ${cur}`;
export const uniqPhone = () => `3${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;

/** A tiny valid PNG (solid colour) written to `path`: used to exercise the real image upload flow. */
export async function makePng(path, rgb = [200, 60, 50], size = 64) {
  const { deflateSync, crc32 } = await import("node:zlib");
  const raw = Buffer.concat(Array.from({ length: size }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => rgb).flat())])));
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0); return Buffer.concat([len, body, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const { writeFileSync } = await import("node:fs");
  writeFileSync(path, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
  return path;
}


// ------------- artifacts and machine-readable results (written on exit) -------------
let flushed = false;
async function flushArtifacts(code) {
  if (flushed) return;
  flushed = true;
  const failed = results.filter((r) => !r.ok);
  fs.mkdirSync(`${ARTIFACTS}/results`, { recursive: true });
  fs.mkdirSync(`${ARTIFACTS}/traces`, { recursive: true });
  const shots = (await Promise.all(failureShots)).filter(Boolean);
  let traces = 0;
  for (const f of tmpTraces) {
    if (failed.length > 0) { try { fs.renameSync(f, `${ARTIFACTS}/traces/${SUITE}-${++traces}.zip`); } catch { /* ignore */ } } else { try { fs.rmSync(f); } catch { /* ignore */ } }
  }
  for (const ctx of liveContexts) {
    // traces are kept only for a run that failed (they are large); a context that is already closed cannot be saved, so suites that close early keep their screenshot only
    try { if (failed.length > 0) { await ctx.tracing.stop({ path: `${ARTIFACTS}/traces/${SUITE}-${++traces}.zip` }); } else { await ctx.tracing.stop(); } } catch { /* context closed */ }
  }
  fs.mkdirSync(`${ARTIFACTS}/logs`, { recursive: true });
  fs.writeFileSync(`${ARTIFACTS}/logs/${SUITE}-browser.log`, browserLog.map((l) => `${l.at} ${l.type} ${l.text}${l.url ? `  @ ${l.url}` : ""}`).join("\n") + "\n");
  fs.writeFileSync(`${ARTIFACTS}/results/${SUITE}.json`, JSON.stringify({ suite: SUITE, exitCode: code ?? 0, checks: results.map((r) => ({ name: r.name, ok: r.ok, detail: redact(String(r.extra ?? "")).slice(0, 200) })), passed: results.filter((r) => r.ok).length, failed: failed.length, skipped: skipped.length, blocked: blocked.length, blockedJourneys: blocked,
    failures: failed.map((r) => ({ name: r.name, detail: redact(String(r.extra ?? "")).slice(0, 300) })), skips: skipped, screenshots: shots, traces, pageErrors: pageErrors.length, finishedAt: new Date().toISOString() }, null, 2));
}
const realExit = process.exit.bind(process);
process.exit = (code) => { flushArtifacts(code).catch(() => {}).finally(() => realExit(code)); };
process.on("uncaughtException", (e) => { check(`${SUITE}: uncaught exception`, false, String(e?.message ?? e).split("\n")[0]); process.exit(1); });
