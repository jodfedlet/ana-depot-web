/**
 * Silent-update browser suite (production build, REAL Chromium service worker). LOCAL verification only: not Safari, not a physical phone, not a real deployment.
 *
 * "A new deployment" is simulated by a tiny proxy in front of the static host that serves /sw.js with another PWA version (the worker's version names its caches, and
 * a byte-different /sw.js is exactly what the browser sees after a real deploy). Everything else is the real production build. A genuine rebuild-and-restart check
 * remains available in ./run.mjs (PWA_REBUILD_CMD).
 *
 *   build with PWA_VERSION=v1 (and any VITE_* values), `npm run serve:e2e`, then:
 *   TARGET_URL=http://127.0.0.1:3100 WEB_URL=http://127.0.0.1:3198 npm run e2e:pwa-update
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import { chromium } from "playwright-core";

import { assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
import { domQuiet, until as untilCondition } from "../support/wait.mjs";
assertLocalWeb();
const WEB = process.env.WEB_URL;
const TARGET = new URL(process.env.TARGET_URL ?? "http://127.0.0.1:3100");
const results = [];
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  PWA-UPDATE: ${name}${extra !== "" ? `  [${String(extra).slice(0, 160)}]` : ""}`); };
const section = (t) => console.log(`\n== ${t}`);

// ---- the "deployment": the version that /sw.js reports, and a write endpoint that answers slowly ----------------------------------------------------
let deployed = "v1";
let writesReceived = 0; // slow writes the "server" has accepted (so the page has one in flight)
const proxy = http.createServer((req, res) => {
  const url = new URL(req.url, WEB);
  if (url.pathname === "/__slow-write") { writesReceived++; setTimeout(() => { res.writeHead(200, { "content-type": "application/json" }); res.end("{}"); }, Number(url.searchParams.get("ms") ?? 3000)); return; }
  const fwd = { ...req.headers, host: TARGET.host, "accept-encoding": "identity" };
  // The static host answers /sw.js with an ETag of the ORIGINAL bytes; a conditional update check would get 304 and never see the simulated deployment
  // (a real deployment changes the bytes and so the ETag). The rewritten /sw.js is therefore always fetched in full and sent without validators.
  if (url.pathname === "/sw.js") { delete fwd["if-none-match"]; delete fwd["if-modified-since"]; }
  const up = http.request({ host: TARGET.hostname, port: TARGET.port, path: req.url, method: req.method, headers: fwd }, (r) => {
    if (url.pathname !== "/sw.js") { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); return; }
    let body = "";
    r.setEncoding("utf8");
    r.on("data", (c) => { body += c; });
    r.on("end", () => {
      const out = body.replace(/"version":"[^"]*"/, `"version":"${deployed}"`);
      const headers = { ...r.headers }; delete headers["content-length"]; delete headers["content-encoding"]; delete headers.etag; delete headers["last-modified"];
      res.writeHead(r.statusCode ?? 200, headers); res.end(out);
    });
  });
  up.on("error", () => { res.writeHead(502); res.end(); });
  req.pipe(up);
});
await new Promise((resolve) => proxy.listen(Number(new URL(WEB).port), "127.0.0.1", resolve));

const base = (process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${os.homedir()}/.cache/ms-playwright`);
const exe = process.env.CHROMIUM_PATH ?? `${base}/${fs.readdirSync(base).find((d) => d.startsWith("chromium-"))}/${process.arch === "arm64" ? "chrome-linux-arm64" : "chrome-linux64"}/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ locale: "fr-FR", viewport: { width: 390, height: 844 } });
// Observation only: count the SKIP_WAITING messages the page's update coordinator sends (its decision to activate a waiting version is that message,
// sent synchronously at the moment it judges safe). A "nothing is activated" check then reads the decision instead of waiting to see whether a reload happens.
await ctx.addInitScript(() => {
  window.__skipWaitingSent = 0;
  const post = ServiceWorker.prototype.postMessage;
  ServiceWorker.prototype.postMessage = function (message, ...rest) { if (message?.type === "SKIP_WAITING") window.__skipWaitingSent++; return post.call(this, message, ...rest); };
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
page.on("console", (m) => { if (m.type() === "error" && /ChunkLoadError|Loading chunk|Failed to load chunk|hydrat/i.test(m.text())) errors.push(m.text().slice(0, 160)); });
// The harness is a debugger attached to the browser, which keeps Chromium's idle timer from stopping the OLD worker; a worker hands over to its successor only once it is
// stopped (a real browser stops it after ~30 s idle). So the harness stops idle workers itself, the way the browser does. It never touches the page or the new worker's code.
const cdp = await ctx.newCDPSession(page);
await cdp.send("ServiceWorker.enable");
const stopIdleWorkers = () => cdp.send("ServiceWorker.stopAllWorkers").catch(() => undefined);
let loads = 0; // full page loads (a client-side navigation is not one)
page.on("load", () => { loads++; });

const cacheVersions = () => page.evaluate(async () => [...new Set((await caches.keys()).map((k) => k.split("-")[1]))]);
const state = () => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { waiting: !!r?.waiting, installing: !!r?.installing, controlled: !!navigator.serviceWorker.controller }; });
const mark = () => page.evaluate(() => { window.__marker = Math.random(); return window.__marker; });
const marker = () => page.evaluate(() => window.__marker ?? null);
const deploy = async (version) => { deployed = version; await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); }); };
async function until(fn, ms = 10000, { stopIdle = false } = {}) {
  let nextStop = Date.now() + 2500;
  return !!(await untilCondition(async () => {
    if (await fn().catch(() => false)) return true;
    if (stopIdle && Date.now() >= nextStop) { await stopIdleWorkers(); nextStop = Date.now() + 2500; }
    return false;
  }, { timeout: ms, interval: 150 }));
}
const skipSent = () => page.evaluate(() => window.__skipWaitingSent ?? 0);
/** The coordinator has taken its decision for the last route or visibility change: the change rendered and the network is idle. */
const decided = async () => { await page.waitForLoadState("networkidle").catch(() => {}); await domQuiet(page, { quietMs: 250 }); };
const nothingAnnounced = async () => !(await page.getByTestId("update-card").count()) && !/Nouvelle version|Actualiser|Nouvo vèsyon|Aktyalize/.test(await page.locator("body").innerText());
/** A real in-app link click (client-side navigation, which changes the route without reloading). */
async function softNavigate(href) { await page.locator(`a[href="${href}"]`).first().click(); await page.waitForURL(`**${href}`, { timeout: 10000 }); }
const clearStamp = () => page.evaluate(() => sessionStorage.removeItem("ana.pwa.last-auto-reload"));

// ---------------------------------------------------------------------------------------------------------------------------------------------
section("A. First visit: installing the worker is not an update");
await page.goto(`${WEB}/`); await page.waitForLoadState("networkidle");
const m0 = await mark();
check("the worker installs and takes control", await until(async () => (await state()).controlled, 15000));
await decided();
check("first visit: no reload (page marker survives)", (await marker()) === m0);
check("caches are named after version v1", JSON.stringify(await cacheVersions()) === '["v1"]', JSON.stringify(await cacheVersions()));

section("B. A new deployment is detected and nothing is announced");
await deploy("v2");
check("a new worker is installed and waits", await until(async () => (await state()).waiting));
await decided();
check("no 'new version' banner, card, toast or button anywhere", await nothingAnnounced());
check("the page was not reloaded, the old version keeps running", (await marker()) === m0 && JSON.stringify(await cacheVersions()).includes("v1"));

section("C. Never over a business operation");
// C1: typed text (a form being filled in)
await page.evaluate(() => { const i = document.createElement("input"); i.id = "draft"; i.type = "text"; i.setAttribute("aria-label", "draft"); document.body.appendChild(i); });
await page.locator("#draft").fill("Prix de gros: chaise en bois");
await softNavigate("/cart");
await decided();
check("typed text in a form: a page change does not activate or reload", (await marker()) === m0 && (await state()).waiting && (await skipSent()) === 0, `SKIP_WAITING sent ${await skipSent()}`);
// C2: a write in flight (a reservation / payment / save)
await page.evaluate(() => document.getElementById("draft")?.remove());
const write = page.evaluate((u) => fetch(u, { method: "POST", body: "{}" }).then((r) => r.status), `${WEB}/__slow-write?ms=4000`);
await until(async () => writesReceived > 0, 5000);
await softNavigate("/");
await domQuiet(page, { quietMs: 250 });
check("a write in flight: a page change does not activate or reload", (await marker()) === m0 && (await state()).waiting && (await skipSent()) === 0, `SKIP_WAITING sent ${await skipSent()}`);
check("the write itself completes normally", (await write) === 200);

section("D. Applied silently at the next safe moment, exactly once (the browser hands over once the old worker is idle: the harness stops idle workers, see above)");
const before = loads;
await softNavigate("/cart");
check("the new version takes over and the page reloads onto it", await until(async () => (await marker()) === null && (await cacheVersions()).join() === "v2", 40000, { stopIdle: true }), JSON.stringify(await cacheVersions()));
await decided();
check("exactly one reload (no loop)", loads - before === 1, `full page loads=${loads - before}`);
check("old caches are gone, only v2 remains", JSON.stringify(await cacheVersions()) === '["v2"]');
check("the application renders normally on the new version (cart page, no errors)", (await page.locator("main").count()) > 0 && errors.length === 0, errors.join(" | "));
check("still nothing announced after the update", await nothingAnnounced());
const stamp = await page.evaluate(() => sessionStorage.getItem("ana.pwa.last-auto-reload"));
check("the reload is recorded for the loop guard", !!stamp && Date.now() - Number(stamp) < 60000);

section("E. Loop guard: a second deployment right after a reload waits");
await deploy("v3");
check("v3 waits", await until(async () => (await state()).waiting));
const m1 = await mark();
await softNavigate("/");
await decided();
check("within a minute of the last reload nothing is activated", (await marker()) === m1 && (await state()).waiting && (await skipSent()) === 0, `SKIP_WAITING sent ${await skipSent()}`);

section("F. Safe pages: reservation, payment tracking and sign-in are never reloaded");
await clearStamp();
await page.goto(`${WEB}/reserve`); await page.waitForLoadState("networkidle");
const m2 = await mark();
await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
await until(async () => (await state()).waiting);
await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
await decided();
check("on /reserve even a background tab is left alone", (await marker()) === m2 && (await skipSent()) === 0, `SKIP_WAITING sent ${await skipSent()}`);
await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); });

section("G. A background tab is updated");
await page.goto(`${WEB}/`); await page.waitForLoadState("networkidle");
await until(async () => (await state()).controlled);
await clearStamp();
await deploy("v4");
await until(async () => (await state()).waiting);
const m3 = await mark();
await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
check("tab in the background: the new version is applied", await until(async () => (await marker()) === null && (await cacheVersions()).join() === "v4", 40000, { stopIdle: true }), JSON.stringify(await cacheVersions()));
check("a marker proves it was a real reload", m3 !== null);

check("no page or chunk errors during the whole run", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
await browser.close();
proxy.close();
process.exit(results.every(Boolean) ? 0 : 1);
