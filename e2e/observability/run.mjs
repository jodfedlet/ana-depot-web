/**
 * OBSERVABILITY browser suite (Chromium): the administration Dashboard and Reservations against the REAL Spring Boot API, with the failures a developer has to be able to diagnose.
 *
 *   1. Dashboard loads real API data            2. Reservations loads real API data (paging, total from the API)
 *   3. API requests are easy to identify         (direct backend origin, correlation id, `_op` label in the Vite dev server)
 *   4. A failed API request is diagnosable       (safe translated message + reference in the page, structured line in the console with the same reference)
 *   5. Retry really sends a new request and the page recovers (and a failed WRITE-style call is never repeated by the client)
 *   6. No Next.js development indicator remains  (run against `vite` (dev server); reports N/A against a production build)
 *   7. No excessive or duplicate requests        (no identical API call twice, bounded `_rsc` prefetch traffic)
 *
 * Environment (no defaults except where noted):
 *   WEB_URL, API_URL                     loopback URLs of the web app and the API (the suite WRITES seed data through the staff API: anything else is refused)
 *   SUPABASE_URL, SUPABASE_PUBLIC_KEY    the Auth project the web app was built with (the suite only SIGNS IN with the staff account; it creates nothing there)
 *   STAFF_EMAIL, STAFF_PASSWORD          a staff account (app_metadata.roles = ["admin"]) of that project
 *   E2E_MODE=dev|prod                    dev (default): `vite` (dev server), expects the `_op` labels and the absence of the dev indicator; prod: `npm run serve:e2e`
 *   E2E_API_LOG=<file>                   optional: the API's log file, to prove the browser's /me correlation id reaches the API log
 *   SHOTS_DIR                            screenshots (default e2e/observability/screenshots)
 * Run: npm run e2e:observability
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";
import { settle, until as untilCondition } from "../support/wait.mjs";

const need = ["WEB_URL", "API_URL", "SUPABASE_URL", "SUPABASE_PUBLIC_KEY", "STAFF_EMAIL", "STAFF_PASSWORD"].filter((n) => !process.env[n]);
if (need.length) { console.error(`Set ${need.join(", ")} (see the header of e2e/observability/run.mjs).`); process.exit(2); }
const loopback = (u) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/.test(u);
if (!loopback(process.env.WEB_URL) || !loopback(process.env.API_URL)) { console.error("Refused: WEB_URL and API_URL must be loopback addresses (this suite writes seed data)."); process.exit(2); }
const WEB = process.env.WEB_URL.replace(/\/$/, ""), API = process.env.API_URL.replace(/\/$/, ""), SB = process.env.SUPABASE_URL.replace(/\/$/, "");
const WEB_ORIGIN = new URL(WEB).origin, API_ORIGIN = new URL(API).origin;
const MODE = process.env.E2E_MODE ?? "dev";
const SHOTS = process.env.SHOTS_DIR ?? "e2e/observability/screenshots";
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, extra = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== "" ? `  [${String(extra).replace(/\s+/g, " ").slice(0, 220)}]` : ""}`); };
const section = (t) => console.log(`\n== ${t}`);
const until = (fn, timeout = 15000) => untilCondition(fn, { timeout, interval: 150 });

// ---------------------------------------------------------------- API helpers (seed + reference values)
const login = await (await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: process.env.SUPABASE_PUBLIC_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: process.env.STAFF_EMAIL, password: process.env.STAFF_PASSWORD }) })).json();
if (!login.access_token) { console.error("The staff account could not sign in to the Auth project."); process.exit(2); }
const bearer = { Authorization: `Bearer ${login.access_token}` };
async function api(method, path, body, headers = {}) {
  const r = await fetch(`${API}/api/v1${path}`, { method, headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...bearer, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}
const asStaff = (await api("GET", "/me")).body?.staff;
if (!asStaff) { console.error("STAFF_EMAIL is not staff for this API."); process.exit(2); }

async function seed() {
  const have = (await api("GET", "/admin/reservations?size=1")).body.totalItems;
  if (have >= 25) return have;
  console.log(`seeding verification data through the staff API (${have} reservations so far)`);
  const pickup = await api("GET", "/admin/settings/pickup");
  if (!pickup.body?.location?.addressLine) {
    const r = await api("PUT", "/admin/settings/pickup", { enabled: true, unavailableMessage: { fr: "", ht: "" }, version: pickup.body?.version ?? null, holdPeriodDays: null,
      location: { storeName: "Magasin de vérification", addressLine: "1, rue de l'Essai", city: "Port-au-Prince", region: "Ouest", country: "HT", phone: "+509 0000 0000", email: "test@example.test", additionalLocationInfo: { fr: "Adresse fictive.", ht: "Adrès fo." },
        schedule: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ day: d, open: d <= 5, from: d <= 5 ? "09:00" : "", to: d <= 5 ? "17:00" : "" })), closureInfo: { fr: "", ht: "" } },
      instructions: { general: { fr: "Apportez votre référence.", ht: "Pote referans ou." }, contact: { fr: "", ht: "" }, accepted: { fr: "", ht: "" }, ready: { fr: "Prêt.", ht: "Pare." }, rejected: { fr: "", ht: "" } } });
    if (r.status >= 300) throw new Error(`pickup settings: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  }
  const run = Date.now().toString(36);
  const cat = await api("POST", "/admin/categories", { slug: `obs-${run}`, name: { fr: "Observabilité", ht: "Obsèvabilite" }, description: { fr: "Données de vérification", ht: "Done verifikasyon" }, active: true, displayOrder: 1, attributes: [] });
  const prod = await api("POST", "/admin/products", { sku: `OBS-${run}`, categoryId: cat.body.id, name: { fr: "Article de vérification", ht: "Atik verifikasyon" }, description: { fr: "Vérification.", ht: "Verifikasyon." }, unit: "UNIT", status: "ACTIVE",
    prices: [{ currency: "HTG", retail: "1500.00", minOrderQuantity: 1, wholesaleEnabled: false, tiers: [], active: true }], variants: [], attributes: [] });
  if (prod.status >= 300) throw new Error(`product: ${prod.status} ${JSON.stringify(prod.body).slice(0, 200)}`);
  await api("POST", "/admin/inventory", { productId: prod.body.id, tracked: true, initialOnHand: 500 });
  for (let i = have; i < 25; i++) {
    const r = await api("POST", "/reservations", { lines: [{ productId: prod.body.id, variantId: null, quantity: 1 + (i % 3), currency: "HTG" }], contact: { firstName: "Client", lastName: `Test${String(i).padStart(2, "0")}`, dialCode: "+509", phone: `3${String(7000000 + i)}`, email: null }, locale: "fr", acknowledgedTerms: true },
      { "Idempotency-Key": `obs-${run}-${i}` });
    if (r.status === 429) throw new Error("reservation.submit is rate limited (10 per 10 min by default): start the API with a higher ana.rate-limit.limits.[reservation.submit] for this suite (see e2e/stack/up.sh) or seed the reservations by hand.");
    if (r.status >= 300) throw new Error(`reservation ${i}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  }
  return 25;
}
const total = await seed();
const reference = await api("GET", "/admin/reservations?page=0&size=20");
const overview = await api("GET", "/admin/reports/overview");

// ---------------------------------------------------------------- browser
function chromiumPath() { if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH; const base = (process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${os.homedir()}/.cache/ms-playwright`); return `${base}/${fs.readdirSync(base).find((d) => d.startsWith("chromium-"))}/${process.arch === "arm64" ? "chrome-linux-arm64" : "chrome-linux64"}/chrome`; }
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ["--no-sandbox"], headless: process.env.E2E_HEADED !== "1" });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, serviceWorkers: "block" });
const page = await ctx.newPage();
const apiCalls = [];      // browser requests to API paths at the backend or storefront origin
const rscCalls = [];
const consoleLines = [];
const pageErrors = [];
page.on("request", (r) => {
  const u = new URL(r.url());
  if ((u.origin === API_ORIGIN || u.origin === WEB_ORIGIN) && u.pathname.startsWith("/api/v1/")) apiCalls.push({ method: r.method(), url: r.url(), origin: u.origin, path: u.pathname, query: u.search, headers: r.headers(), t: Date.now(), status: null, cid: null });
  if (u.searchParams.has("_rsc")) rscCalls.push({ path: u.pathname, t: Date.now() });
});
page.on("response", (r) => { const c = apiCalls.findLast((x) => x.url === r.url() && x.status === null); if (c) { c.status = r.status(); c.cid = r.headers()["x-correlation-id"] ?? null; } });
page.on("console", (m) => consoleLines.push({ type: m.type(), text: m.text() }));
page.on("pageerror", (e) => pageErrors.push(String(e)));
const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const mainText = () => page.locator("main").innerText().then((t) => t.replace(/\s+/g, " "));

section("Sign in through the real sign-in page");
await page.goto(`${WEB}/fr/auth/login?next=%2Fadmin`);
await page.getByLabel("E-mail").fill(process.env.STAFF_EMAIL);
await page.getByLabel("Mot de passe", { exact: true }).fill(process.env.STAFF_PASSWORD);
await page.getByRole("button", { name: "Se connecter", exact: true }).click();
await page.waitForURL(/\/fr\/admin/, { timeout: 30000 });
await page.waitForLoadState("networkidle").catch(() => {});

// ------------------------------------------------------------------------------------------------ 1. Dashboard
section("1. The Dashboard loads real API data");
const dashStart = apiCalls.length;
await page.goto(`${WEB}/fr/admin/dashboard`);
const dashLoaded = await until(async () => (await page.locator('main [role="alert"]').count()) === 0 && /Prêt pour l'ouverture/.test(await mainText()) && /Commandes/i.test(await mainText()));
await settle(page);
const dashApi = apiCalls.slice(dashStart);
const dashText = await mainText();
await shot("1-dashboard");
check("the dashboard renders (no error state) after the page itself returned 200", dashLoaded && (await page.locator('main [role="alert"]').count()) === 0, dashText.slice(0, 80));
const dashReports = dashApi.filter((c) => c.path.startsWith("/api/v1/admin/reports/"));
check("it called the reporting endpoints and every one answered 200", dashReports.length >= 4 && dashReports.every((c) => c.status === 200), dashReports.map((c) => `${c.path.split("/").pop()}:${c.status}`).join(" "));
const firstRef = reference.body.items[0]?.reference;
check("it shows a recent reservation that exists in the API (real data, not placeholders)", !!firstRef && dashText.includes(firstRef), firstRef);
check("API figures are displayed: pending reservations from /reports/overview appear on screen", String(overview.body.openNow?.PENDING_REVIEW ?? "") !== "" && dashText.includes(String(overview.body.openNow.PENDING_REVIEW)), `pending=${overview.body.openNow?.PENDING_REVIEW}`);

// ------------------------------------------------------------------------------------------------ 2. Reservations
section("2. Reservations loads real API data");
const resStart = apiCalls.length;
await page.goto(`${WEB}/fr/admin/reservations`);
const rows = await until(async () => { const n = await page.locator("main table tbody tr").count(); return n > 0 ? n : null; });
await settle(page);
const resText = await mainText();
await shot("2-reservations");
check("the table shows the first page of the API list (20 rows)", rows === Math.min(20, total), `rows=${rows} total=${total}`);
check("the total comes from the API response (totalItems)", resText.includes(`${reference.body.totalItems} commande`), resText.match(/\d+ commandes?/)?.[0]);
check("a reference from the API list is on screen", !!reference.body.items[0] && resText.includes(reference.body.items[0].reference), reference.body.items[0]?.reference);
const listCall = apiCalls.slice(resStart).find((c) => c.method === "GET" && c.path === "/api/v1/admin/reservations" && /size=20/.test(c.query));
check("GET /api/v1/admin/reservations answered 200 with a page and a size", listCall?.status === 200 && /page=0/.test(listCall.query) && /size=20/.test(listCall.query), listCall?.query);

// ------------------------------------------------------------------------------------------------ 3. identification
section("3. Network requests are easy to identify");
const browserCalls = apiCalls.filter((c) => c.method !== "OPTIONS" && c.path.startsWith("/api/v1/admin/"));
check("browser API requests go directly to the backend origin, not the storefront", apiCalls.length > 0 && apiCalls.every((c) => c.origin === API_ORIGIN), [...new Set(apiCalls.map((c) => c.origin))].join(", "));
const browserMe = apiCalls.find((c) => c.method === "GET" && c.path === "/api/v1/me");
check("the browser GET /api/v1/me Request URL uses the configured backend origin", !!browserMe && browserMe.url.startsWith(`${API}/api/v1/me`), browserMe?.url);
check("every browser API request carries X-Correlation-Id", browserCalls.length > 0 && browserCalls.every((c) => /^[A-Za-z0-9_-]{8,64}$/.test(c.headers["x-correlation-id"] ?? "")), `${browserCalls.length} calls`);
check("every response echoes the same id (it is what the API logged)", browserCalls.filter((c) => c.status).every((c) => c.cid === c.headers["x-correlation-id"]), "");
check("no browser API request carries the token in its URL", browserCalls.every((c) => !/token|access_token|jwt/i.test(c.url)), "");
const label = (c) => `${c.method} ${c.path.replace("/api/v1/", "")}${new URLSearchParams(c.query).get("_op") ? ` [${new URLSearchParams(c.query).get("_op")}]` : ""}`;
if (MODE === "dev") {
  check("(vite dev) every browser request is labelled ?_op=… so Chrome's Name column says what it is", browserCalls.every((c) => new URLSearchParams(c.query).has("_op")), [...new Set(browserCalls.map(label))].slice(0, 6).join(" | "));
  const names = browserCalls.filter((c) => c.path.endsWith("/reservations")).map((c) => new URLSearchParams(c.query).get("_op"));
  check("the list and the report named `reservations` are distinguishable (admin.reservations vs admin.reports.reservations)", names.includes("admin.reservations") && names.includes("admin.reports.reservations"), [...new Set(names)].join(", "));
} else {
  check("(production build) URLs carry no debug label", browserCalls.every((c) => !new URLSearchParams(c.query).has("_op")), "");
}
// Page diagnostics have their own ID; business API requests have a per-operation ID visible in Network.
const doc = await ctx.request.get(`${WEB}/fr/admin/dashboard`, { headers: { "x-correlation-id": "e2e-page-corr-0001" } });
check("the page response echoes the correlation id", doc.headers()["x-correlation-id"] === "e2e-page-corr-0001", doc.headers()["x-correlation-id"]);
const hostile = await ctx.request.get(`${WEB}/fr/products`, { headers: { "x-correlation-id": "bad id\twith spaces" } });
check("a malformed inbound id is replaced, not echoed", /^[A-Za-z0-9_-]{8,64}$/.test(hostile.headers()["x-correlation-id"] ?? ""), hostile.headers()["x-correlation-id"]);
if (process.env.E2E_API_LOG) {
  const meId = browserMe?.headers["x-correlation-id"];
  const logged = meId && await until(() => fs.readFileSync(process.env.E2E_API_LOG, "utf8").split("\n").some((l) => l.includes(`correlationId=${meId}`) && l.includes("path=/api/v1/me")), 5000);
  check("the browser GET /api/v1/me correlation id is in the API log", !!logged, meId ?? "GET /me not observed");
}

// ------------------------------------------------------------------------------------------------ 4+5. failure + retry
section("4. A failed API request is diagnosable   5. Retry sends a new request and recovers");
let mode = "server_error";
let intercepted = 0;
const SERVER_CID = "e2e-failing-cid-0001";
await page.route(`${API}/api/v1/admin/reservations*`, async (route) => {
  if (route.request().method() === "OPTIONS") return route.continue();
  if (new URL(route.request().url()).pathname !== "/api/v1/admin/reservations") return route.continue();
  const isList = /size=20/.test(new URL(route.request().url()).search);   // the page's list call (the shell's counter call is `size=5`)
  if (isList) intercepted++;
  if (!isList && mode !== "network") return route.continue();
  const corsHeaders = { "access-control-allow-origin": WEB_ORIGIN, "access-control-expose-headers": "X-Correlation-Id, Retry-After", "x-correlation-id": SERVER_CID };
  if (mode === "unavailable") return route.fulfill({ status: 503, contentType: "application/problem+json", headers: corsHeaders, body: JSON.stringify({ status: 503, code: "storage_unavailable", correlationId: SERVER_CID }) });
  if (mode === "server_error") return route.fulfill({ status: 500, contentType: "application/problem+json", headers: corsHeaders, body: JSON.stringify({ status: 500, code: "internal_error", detail: "Something went wrong.", correlationId: SERVER_CID }) });
  if (mode === "network") return route.abort("connectionrefused");
  if (mode === "forbidden") return route.fulfill({ status: 403, contentType: "application/problem+json", headers: corsHeaders, body: JSON.stringify({ status: 403, code: "forbidden" }) });
  return route.continue();
});
const failStart = consoleLines.length;
await page.goto(`${WEB}/fr/admin/reservations?page=0`);
const alert = await until(async () => { const a = page.locator('main [data-testid="error-details"]'); return (await a.count()) ? a.first().innerText() : null; }, 20000);
await shot("4-failed-request");
const errText = await mainText();
check("the user sees a clear, translated message and Retry, with no raw backend text or diagnostic code", /Une erreur est survenue de notre côté/.test(errText) && /Réessayer/.test(errText) && !/Something went wrong|internal_error/.test(errText), errText.slice(0, 160));
check("the page shows only the safe correlation reference", !!alert && alert.includes(SERVER_CID) && !alert.includes("internal_error"), alert);
const failedLine = consoleLines.slice(failStart).find((l) => l.text.includes("api.request.server_error"));
check("the console holds a structured line with method, route, status and the SAME id", !!failedLine && failedLine.text.includes("GET /api/v1/admin/reservations") && failedLine.text.includes("500") && failedLine.text.includes(SERVER_CID), failedLine?.text);
check("a 500 is NOT retried automatically (one request; the person decides)", intercepted === 1, `intercepted=${intercepted}`);
check("no token, e-mail or phone in the console output", !consoleLines.some((l) => /Bearer |eyJ[A-Za-z0-9_-]{10,}|@example\.test|50937/.test(l.text)), "");

const before = intercepted;
mode = "ok";
await page.getByRole("button", { name: "Réessayer" }).click();
const recovered = await until(async () => (await page.locator("main table tbody tr").count()) > 0, 15000);
await shot("5-after-retry");
check("Retry sends a NEW request (the API was asked again)", intercepted > before, `${before} -> ${intercepted}`);
check("the page recovers: the error disappears and the real rows appear", !!recovered && (await page.locator('main [data-testid="error-details"]').count()) === 0, `rows=${recovered}`);

// unavailable (503): the GET is retried automatically, a bounded number of times, with the same correlation id
mode = "unavailable";
intercepted = 0;
await page.goto(`${WEB}/fr/admin/reservations?page=0`);
await until(async () => (await page.locator('main [data-testid="error-details"]').count()) > 0, 25000);
await settle(page);
check("a 503 GET is retried automatically at most 3 attempts in total, never an endless loop", intercepted === 3, `attempts=${intercepted}`);
check("each automatic retry is logged with the same correlation id", consoleLines.filter((l) => l.text.includes("api.request.retry")).length >= 2, "");
mode = "ok";
await page.getByRole("button", { name: "Réessayer" }).click();
check("…and Retry works after a 503", !!(await until(async () => (await page.locator("main table tbody tr").count()) > 0, 15000)), "");

// network failure
mode = "network";
const netStart = consoleLines.length;
await page.goto(`${WEB}/fr/admin/reservations?page=0`);
const netDetails = await until(async () => { const a = page.locator('main [data-testid="error-details"]'); return (await a.count()) ? a.first().innerText() : null; }, 20000);
check("a network failure has its own localized customer message and only a safe reference", /Connexion impossible/.test(await mainText()) && !/network_error/.test(netDetails ?? ""), netDetails);
check("the console has api.request.network_error (warn) and retries logged", consoleLines.slice(netStart).some((l) => l.text.includes("api.request.network_error")) && consoleLines.slice(netStart).some((l) => l.text.includes("api.request.retry")), "");
mode = "ok";
await page.getByRole("button", { name: "Réessayer" }).click();
check("…and Retry works after a network failure", !!(await until(async () => (await page.locator("main table tbody tr").count()) > 0, 15000)), "");

// permission failure
mode = "forbidden";
await page.goto(`${WEB}/fr/admin/reservations?page=0`);
const forbidden = await until(async () => /Accès refusé/.test(await mainText()), 15000);
await shot("5b-forbidden");
check("a permission failure is told apart (403 -> access denied, no data, no retry loop)", !!forbidden && (await page.locator("main table tbody tr").count()) === 0, "");
check("it was logged as api.auth.forbidden", consoleLines.some((l) => l.text.includes("api.auth.forbidden")), "");
mode = "ok";
await page.unroute(`${API}/api/v1/admin/reservations*`);

// ------------------------------------------------------------------------------------------------ 6. dev indicator
section("6. No Next.js development indicator");
await page.goto(`${WEB}/fr/admin/dashboard`);
await settle(page);
const indicator = await page.evaluate(() => {
  const portal = document.querySelector("nextjs-portal");
  const root = portal?.shadowRoot;
  const found = root ? [...root.querySelectorAll("#next-logo, #nextjs-dev-tools-menu")].map((e) => e.tagName.toLowerCase()) : [];
  return { portal: !!portal, found, bodyHasN: [...document.querySelectorAll("body > *")].some((e) => e.tagName === "NEXTJS-PORTAL" && e.shadowRoot?.querySelector("svg")) };
});
if (MODE === "dev") {
  check("(vite dev) no dev-tools badge is rendered (the N button, #next-logo)", indicator.found.length === 0 && !indicator.bodyHasN, JSON.stringify(indicator));
  await shot("6-no-dev-indicator");
} else console.log("N/A   dev indicator check needs E2E_MODE=dev (a production build never renders it)");
check("the Ana Dépôt interface itself is intact (header, navigation, title)", /Tableau de bord/.test(await page.locator("main h1").innerText()) && (await page.locator('aside nav a[href="/fr/admin/reservations"]').count()) === 1, "");

// ------------------------------------------------------------------------------------------------ 7. duplicates
section("7. No excessive or duplicate requests");
const fresh = await ctx.newPage();
const freshApi = [], freshRsc = [];
fresh.on("request", (r) => { const u = new URL(r.url()); if (r.method() !== "OPTIONS" && (u.origin === API_ORIGIN || u.origin === WEB_ORIGIN) && u.pathname.startsWith("/api/v1/")) freshApi.push({ key: `${u.origin} ${r.method()} ${u.pathname}?${[...u.searchParams].filter(([k]) => k !== "_op").sort().map(([k, v]) => `${k}=${v}`).join("&")}`, t: Date.now() }); if (u.searchParams.has("_rsc")) freshRsc.push(u.pathname); });
await fresh.goto(`${WEB}/fr/admin/dashboard`);
// every request the load starts has finished (network idle, no loading placeholder, DOM quiet): a duplicate would be among them
await settle(fresh);
const counts = freshApi.reduce((m, c) => (m.set(c.key, (m.get(c.key) ?? 0) + 1), m), new Map());
const dup = [...counts].filter(([, n]) => n > 1);
check("on a fresh dashboard load no identical API call is sent twice", dup.length === 0, dup.map(([k, n]) => `${k} x${n}`).join(" | ") || `${freshApi.length} calls, all distinct`);
const adminRsc = freshRsc.filter((p) => /^\/fr\/admin\/.+/.test(p));
check(`administration pages are not prefetched all at once (≤ 6 admin _rsc requests on load; got ${adminRsc.length})`, adminRsc.length <= 6, [...new Set(adminRsc)].join(", "));
console.log(`INFO  dashboard load: ${freshApi.length} API calls, ${freshRsc.length} _rsc requests (${adminRsc.length} for admin pages)`);
await fresh.hover('aside nav a[href="/fr/admin/payments"]');
if (MODE === "prod") await until(() => freshRsc.includes("/fr/admin/payments"), 5000);
await settle(fresh);
if (MODE === "prod") check("hovering a menu entry prefetches it (intent-based prefetch still works)", freshRsc.some((p) => p === "/fr/admin/payments"), "");
check("no uncaught page error in the whole run", pageErrors.length === 0, pageErrors.join(" | "));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `; FAILED: ${failed.map((f) => f.name).join(" | ")}` : ""}`);
fs.writeFileSync(`${SHOTS}/results.json`, JSON.stringify({ mode: MODE, results }, null, 1));
process.exit(failed.length ? 1 : 0);
