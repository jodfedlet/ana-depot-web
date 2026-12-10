#!/usr/bin/env node
/**
 * HTTP smoke matrix for the STATIC site (a local server on ./dist, a deployed Cloudflare static-assets Worker or a Render static site). Read-only: GET only, no sign-in.
 *   node scripts/cf-smoke.mjs <base-url> [--rounds=1] [--timeout=20000] [--api=https://api.example.com]
 * Checks, for every request: no 5xx, no hang, the expected status. And on top:
 *  - every SPA deep link (storefront, account, auth, admin; the former /fr, /ht, /en addresses too) answers 200 with the app shell, with no redirect by the host;
 *  - prerendered public pages carry their own <title> and canonical (crawlers without JavaScript);
 *  - /api/** is a real 404 here: the static host has NO API and NO proxy (the browser calls Spring Boot directly);
 *  - a host configured wrongly shows up as parameter addresses answering 404 and as missing headers (the 2026-12-09 incident: a Render static site ignores
 *    dist/_redirects and dist/_headers; scripts/render-configure.mjs applies the same rules there);
 *  - security headers on every HTML response, the CSP connect-src names the API origin (when --api is given), private pages are `no-store`,
 *    hashed assets are immutable, the service worker revalidates.
 * Exit 0 = everything as expected. Behind Cloudflare Access: export CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET (a service token).
 */
const base = (process.argv[2] ?? "").replace(/\/+$/, "");
const opt = (name, d) => (process.argv.find((a) => a.startsWith(`--${name}=`)) ?? "").split("=").slice(1).join("=") || d;
const ROUNDS = Number(opt("rounds", 1)) || 1;
const TIMEOUT = Number(opt("timeout", 20000)) || 20000;
const API = opt("api", "");
if (!/^https?:\/\//.test(base)) { console.error("Usage: node scripts/cf-smoke.mjs <base-url> [--rounds=1] [--timeout=20000] [--api=<api-origin>]"); process.exit(2); }

const ACCESS = process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET ? { "CF-Access-Client-Id": process.env.CF_ACCESS_CLIENT_ID, "CF-Access-Client-Secret": process.env.CF_ACCESS_CLIENT_SECRET } : {};
const SHELL = /<div id="root"/;

const spa = [
  "/", "/products", "/products/some-product", "/categories", "/categories/some-category", "/search?q=x", "/cart", "/checkout", "/reserve",
  "/reserve/confirmation/ANA-TEST00", "/reservations", "/reservations/ANA-TEST00", "/info/terms", "/info/privacy", "/payment/return", "/payment/cancelled",
  "/account", "/account/profile", "/account/reservations", "/account/orders", "/account/join-team",
  "/auth/login", "/auth/sign-up", "/auth/sign-up-success", "/auth/forgot-password", "/auth/update-password", "/auth/error", "/auth/callback?code=x",
  "/admin", "/admin/dashboard", "/admin/products", "/admin/products/new", "/admin/products/11111111-1111-1111-1111-111111111111", "/admin/categories", "/admin/inventory",
  "/admin/reservations", "/admin/reservations/ANA-TEST00", "/admin/orders", "/admin/customers", "/admin/payments", "/admin/manual-payments", "/admin/notifications",
  "/admin/reports", "/admin/settings", "/admin/team", "/embed/catalog",
  "/fr", "/ht/admin", "/en/admin", "/fr/products", "/ht/auth/login",
];
/** Unknown pages: a REAL 404 (no soft 404 for crawlers) whose body is the app (noindex), which shows the not-found view in the visitor's language. */
const unknown = ["/unknown-page", "/admin/sign-up", "/fr/unknown-page", "/products/a/b"];
/** [path, expected title fragment]: a prerendered page has its own description (the generic shell has none). */
const prerendered = [["/", "Ana Dépôt"], ["/products", null], ["/info/terms", null]];
const statics = ["/sw.js", "/manifest.webmanifest", "/robots.txt", "/offline", "/offline.css", "/offline.js", "/icons/icon-192.png", "/sample/placeholder.svg", "/favicon.ico"];
const apiPaths = ["/api/v1/categories", "/api/v1/products?page=0", "/api/revalidate-catalog"];

const rows = [];
const record = (ok, label, status, ms, note = "") => {
  rows.push({ ok, label, status, ms, note });
  console.log(`${ok ? "PASS" : "FAIL"}  ${String(status).padStart(3)}  ${String(ms).padStart(5)} ms  ${label}${note ? `  [${note}]` : ""}`);
};
async function get(path) {
  const t0 = performance.now();
  try {
    const res = await fetch(base + path, { headers: ACCESS, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT) });
    const body = await res.text();
    return { res, body, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { res: null, body: "", ms: Math.round(performance.now() - t0), error: e.name === "TimeoutError" ? `HUNG (> ${TIMEOUT} ms)` : `${e.name}: ${e.message}` };
  }
}
const header = (r, name) => r.res?.headers.get(name) ?? "";

for (let round = 1; round <= ROUNDS; round++) {
  console.log(`\n--- round ${round}/${ROUNDS}: SPA deep links ---`);
  for (const path of spa) {
    const r = await get(path);
    const csp = header(r, "content-security-policy") || header(r, "content-security-policy-report-only");
    const problems = [
      r.error,
      r.res?.status !== 200 && `status ${r.res?.status}`,
      !SHELL.test(r.body) && "no app shell",
      !csp && "no CSP",
      header(r, "x-content-type-options") !== "nosniff" && "no nosniff",
      API && !/connect-src[^;]*/.exec(csp)?.[0].includes(API) && "CSP connect-src lacks the API origin",
      /\/(admin|account|auth|reservations|payment)(\/|$)/.test(path.split("?")[0]) && !/no-store/.test(header(r, "cache-control")) && "private page is cacheable",
      // a Render static site cannot remove a header for one path, so its embed pages stay unframeable
      path.includes("/embed/") ? !header(r, "rndr-id") && /frame-ancestors 'none'/.test(csp) && "embed not frameable" : !/frame-ancestors 'none'/.test(csp) && header(r, "x-frame-options") !== "DENY" && "frameable",
    ].filter(Boolean);
    record(problems.length === 0, `GET ${path}`, r.res?.status ?? 0, r.ms, problems.join(", "));
  }

  console.log("\n--- unknown pages ---");
  for (const path of unknown) {
    const r = await get(path);
    record(r.res?.status === 404 && SHELL.test(r.body) && /noindex/.test(r.body), `GET ${path} is a 404`, r.res?.status ?? 0, r.ms, r.error ?? "");
  }

  console.log("\n--- prerendered heads (crawlers without JavaScript) ---");
  for (const [path, title] of prerendered) {
    const r = await get(path);
    const t = /<title[^>]*>([^<]*)<\/title>/.exec(r.body)?.[1] ?? "";
    const canonical = /<link rel="canonical" href="([^"]+)"/.exec(r.body)?.[1] ?? "";
    const described = /<meta name="description" content="[^"]+"/.test(r.body);
    const ok = r.res?.status === 200 && described && t.length > 0 && (!title || t.includes(title)) && (canonical === "" || canonical.endsWith(path));
    record(ok, `head ${path}`, r.res?.status ?? 0, r.ms, `title="${t}" canonical=${canonical || "(none: VITE_SITE_URL unset)"}`);
  }

  console.log("\n--- static files ---");
  for (const path of statics) {
    const r = await get(path);
    const problems = [r.error, r.res?.status !== 200 && `status ${r.res?.status}`, path === "/sw.js" && !/no-cache/.test(header(r, "cache-control")) && "service worker is cacheable"].filter(Boolean);
    record(problems.length === 0, `GET ${path}`, r.res?.status ?? 0, r.ms, problems.join(", "));
  }
  const shell = await get("/auth/login");
  const asset = /src="(\/assets\/[^"]+\.js)"/.exec(shell.body)?.[1];
  if (asset) {
    const r = await get(asset);
    record(r.res?.status === 200 && /immutable/.test(header(r, "cache-control")), `GET ${asset} (hashed asset)`, r.res?.status ?? 0, r.ms, header(r, "cache-control"));
  } else record(false, "hashed entry script referenced by the shell", 0, 0, "not found");

  console.log("\n--- no API and no proxy on the static host ---");
  for (const path of apiPaths) {
    const r = await get(path);
    record(r.res?.status === 404 && !SHELL.test(r.body), `GET ${path} is a real 404`, r.res?.status ?? 0, r.ms, r.error ?? "");
  }
  const missing = await get("/assets/this-file-does-not-exist.js");
  record(missing.res?.status === 404, "GET a missing asset is a 404", missing.res?.status ?? 0, missing.ms, missing.error ?? "");
}
const failed = rows.filter((r) => !r.ok);
const slow = rows.filter((r) => r.ms > 3000 && r.ok);
console.log(`\n${rows.length - failed.length}/${rows.length} checks as expected; ${failed.length} failed; ${slow.length} slower than 3 s`);
for (const f of failed.slice(0, 30)) console.log(`  FAIL ${f.status} ${f.label} ${f.note}`);
process.exit(failed.length ? 1 : 0);
