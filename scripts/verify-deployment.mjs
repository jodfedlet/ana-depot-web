#!/usr/bin/env node
/**
 * Verifies a build BEFORE it is deployed, against the values it is meant for. Read-only: it never deploys or changes anything.
 *
 *   EXPECT_API=https://api.example.com EXPECT_SITE=https://www.example.com EXPECT_SUPABASE=https://<ref>.supabase.co [EXPECT_ASSETS=https://img.example.com] EXPECT_UPLOAD=https://<account-id>.r2.cloudflarestorage.com \
 *     node scripts/verify-deployment.mjs            # checks out/
 *     node scripts/verify-deployment.mjs --live     # also reads the real API and Supabase: health, CORS for EXPECT_SITE, sign-in settings (needs SUPABASE_KEY, the PUBLIC key)
 *     EXPECT_UPLOAD_BUCKETS=<uploads-bucket>,<receipts-bucket> ... --live    # also the CORS rule and privacy of those buckets (unauthenticated requests only; no credential)
 *     node scripts/verify-deployment.mjs --site https://<deployment>   # checks a deployed (or locally previewed) site: nested routes, refresh, redirects, headers, 404
 *
 * --allow-local accepts loopback/http values (a rehearsal on this machine). Without it any of them fails: a build for localhost must never be uploaded.
 * Not checked here because nothing public reports it: Supabase Site URL and Redirect URLs, Cloudflare project settings, bucket lifecycle rules, public domains attached to a bucket.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const live = args.includes("--live");
const allowLocal = args.includes("--allow-local");
const siteArg = args.includes("--site") ? args[args.indexOf("--site") + 1] : null;
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");

const results = [];
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== "" ? `  [${String(extra).slice(0, 200)}]` : ""}`); };
const originOf = (v) => { try { return new URL(v).origin; } catch { return null; } };
const isLocal = (v) => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(v) || v.startsWith("http://");

const API = originOf(process.env.EXPECT_API);
const SITE = originOf(process.env.EXPECT_SITE);
const SUPABASE = originOf(process.env.EXPECT_SUPABASE);
const ASSETS = (process.env.EXPECT_ASSETS ?? "").split(",").map((v) => originOf(v.trim())).filter(Boolean);
const UPLOAD = (process.env.EXPECT_UPLOAD ?? "").split(",").map((v) => originOf(v.trim())).filter(Boolean);
if (!siteArg && (!API || !SITE || !SUPABASE)) {
  console.error("Set EXPECT_API, EXPECT_SITE and EXPECT_SUPABASE (the origins this build is meant for), or use --site <url>.");
  process.exit(2);
}

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}
const read = (file) => (fs.existsSync(path.join(out, file)) ? fs.readFileSync(path.join(out, file), "utf8") : "");

function checkBuild() {
  if (!allowLocal) for (const [name, value] of [["EXPECT_API", API], ["EXPECT_SITE", SITE], ["EXPECT_SUPABASE", SUPABASE], ...ASSETS.map((a) => ["EXPECT_ASSETS", a]), ...UPLOAD.map((u) => ["EXPECT_UPLOAD", u])]) check(`${name} is a public HTTPS origin`, !isLocal(value), value);
  check("out/ is a complete export", ["index.html", "fr.html", "ht.html", "fr/404.html", "ht/404.html", "404.html", "_headers", "_redirects", "sw.js", "manifest.webmanifest", "robots.txt", "sitemap.xml"].every((f) => fs.existsSync(path.join(out, f))));
  const all = files(out);
  check("no Worker or Pages Function is part of the output", !all.some((f) => /(^|\/)(_worker\.js|_routes\.json)$/.test(f)) && !fs.existsSync(path.join(root, "functions")) && !fs.readdirSync(root).some((f) => /^wrangler\.(jsonc?|toml)$/.test(f)));
  const headers = read("_headers");
  const connect = headers.match(/connect-src ([^;\n]+)/)?.[1]?.split(/\s+/) ?? [];
  const allowed = new Set(["'self'", API, SUPABASE, ...ASSETS, ...UPLOAD]);
  check("the CSP lets the browser connect to exactly this API, this Supabase project, the asset origins and the upload origins", connect.includes(API) && connect.includes(SUPABASE) && connect.every((c) => allowed.has(c)), connect.join(" "));
  if (UPLOAD.length) {
    check("the CSP lets the browser upload to the storage endpoint (EXPECT_UPLOAD)", UPLOAD.every((u) => connect.includes(u)), connect.join(" "));
    const images = headers.match(/img-src ([^;\n]+)/)?.[1]?.split(/\s+/) ?? [];
    check("an upload origin is not also an image source (private storage serves no page content)", UPLOAD.every((u) => ASSETS.includes(u) || !images.includes(u)), images.join(" "));
  } else if (allowLocal) console.log("SKIP  upload origin (set EXPECT_UPLOAD to the storage endpoint origin; without NEXT_PUBLIC_UPLOAD_ORIGINS uploads are blocked)");
  else check("EXPECT_UPLOAD is given (a build without NEXT_PUBLIC_UPLOAD_ORIGINS cannot upload images or receipts)", false);
  const sw = read("sw.js");
  check("the service worker keeps catalog answers of this API only", sw.includes(`"apiOrigin":"${API}"`), sw.match(/"apiOrigin":[^,}]+/)?.[0]);
  const scripts = all.filter((f) => /_next\/static\/.*\.js$/.test(f)).map((f) => fs.readFileSync(f, "utf8"));
  check("the browser bundle calls this API and this Supabase project", scripts.some((s) => s.includes(API)) && scripts.some((s) => s.includes(SUPABASE)));
  if (!allowLocal) {
    const local = /https?:\/\/(?:127\.0\.0\.1|localhost):(?!3000\b)\d+/; // (:3000 is the code's own development fallback, never a configured value)
    const found = all.filter((f) => /\.(js|html|txt|xml|json|webmanifest)$|_headers$/.test(f) && local.test(fs.readFileSync(f, "utf8")));
    check("no file refers to a local service", found.length === 0, found.slice(0, 3).map((f) => path.relative(out, f)).join(", "));
    check("the CSP carries no local or plain-http origin", !/(localhost|127\.0\.0\.1|(^|\s)http:\/\/)/.test(connect.join(" ")));
  }
  check("canonical URLs, robots.txt and the sitemap use the site origin", read("fr.html").includes(`<link rel="canonical" href="${SITE}/fr"`) && read("robots.txt").includes(`${SITE}/sitemap.xml`) && read("sitemap.xml").includes(`<loc>${SITE}/fr</loc>`));
  const sitemap = read("sitemap.xml");
  console.log(`INFO  sitemap: ${(sitemap.match(/\/fr\/products\/[^<"]+<\/loc>/g) ?? []).length} products, ${(sitemap.match(/\/fr\/categories\/[^<"]+<\/loc>/g) ?? []).length} categories`);
  const secret = /sb_secret_[A-Za-z0-9_-]{20,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|postgres(ql)?:\/\/[^\s"'`]+@|sk_(live|test)_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{16,}/;
  const leaked = all.filter((f) => /\.(js|html|txt|json|css|xml)$/.test(f) && secret.test(fs.readFileSync(f, "utf8")));
  check("no secret key, private key or database address in the output", leaked.length === 0, leaked.slice(0, 3).map((f) => path.relative(out, f)).join(", "));
  const jwts = [...new Set(scripts.flatMap((s) => s.match(/eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/g) ?? []))];
  const roles = jwts.map((t) => { try { return JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).role; } catch { return "unreadable"; } });
  check("any token embedded in the bundle is only the public anon key", roles.every((r) => r === "anon"), roles.join(","));
}

async function checkLive() {
  const get = (url, init) => fetch(url, { signal: AbortSignal.timeout(15_000), ...init });
  const health = await get(`${API}/actuator/health/readiness`).catch((e) => e);
  check("API readiness is UP", health.status === 200, health.status ?? health.message);
  const preflight = (origin) => get(`${API}/api/v1/me`, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization,x-correlation-id" } });
  const mine = await preflight(SITE).catch(() => null);
  check("API CORS allows the storefront origin with the headers the app sends", mine?.status === 200 && mine.headers.get("access-control-allow-origin") === SITE && /authorization/i.test(mine.headers.get("access-control-allow-headers") ?? ""), `${mine?.status} ${mine?.headers.get("access-control-allow-origin")}`);
  const evil = await preflight("https://not-the-storefront.example").catch(() => null);
  check("API CORS refuses another origin", !evil?.headers.get("access-control-allow-origin"), evil?.headers.get("access-control-allow-origin"));
  const anonymous = await get(`${API}/api/v1/admin/products`).catch(() => null);
  check("API refuses anonymous administration requests", anonymous?.status === 401, anonymous?.status);
  const products = await get(`${API}/api/v1/products?page=0&size=100`).then((r) => r.json()).catch(() => null);
  const images = [...new Set((products?.items ?? []).flatMap((p) => p.images ?? []).map((i) => originOf(i.url)).filter(Boolean))];
  check("every product image origin is in EXPECT_ASSETS (the CSP and the service worker need it)", images.every((o) => ASSETS.includes(o)), images.join(" ") || "no product images");
  const buckets = (process.env.EXPECT_UPLOAD_BUCKETS ?? "").split(",").map((b) => b.trim()).filter(Boolean);
  for (const bucket of buckets) {
    const object = `${UPLOAD[0]}/${bucket}/deployment-check-${Date.now()}`;
    const ask = (origin, method) => get(object, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": "content-type" } }).catch(() => null);
    for (const method of ["PUT", "GET"]) {
      const r = await ask(SITE, method);
      check(`bucket ${bucket}: CORS allows ${method} from exactly the storefront origin`, r?.headers.get("access-control-allow-origin") === SITE, `${r?.status} ${r?.headers.get("access-control-allow-origin")}`);
    }
    const foreign = await ask("https://not-the-storefront.example", "PUT");
    check(`bucket ${bucket}: CORS refuses another origin`, !foreign?.headers.get("access-control-allow-origin"), foreign?.headers.get("access-control-allow-origin"));
    const unsigned = await get(object).catch(() => null);
    check(`bucket ${bucket}: an unsigned request is refused`, !!unsigned && unsigned.status >= 400 && unsigned.status < 500 && unsigned.status !== 404, unsigned?.status);
  }
  if (!buckets.length) console.log("SKIP  private bucket CORS (set EXPECT_UPLOAD_BUCKETS)");
  if (process.env.SUPABASE_KEY) {
    const settings = await get(`${SUPABASE}/auth/v1/settings`, { headers: { apikey: process.env.SUPABASE_KEY } }).catch(() => null);
    check("Supabase answers its public sign-in settings to the publishable key", settings?.status === 200, settings?.status);
  } else console.log("SKIP  Supabase sign-in settings (set SUPABASE_KEY to the PUBLIC key)");
}

async function checkSite(base) {
  const get = (p) => fetch(`${base}${p}`, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
  for (const p of ["/fr", "/ht/products", "/fr/products/any-slug", "/ht/categories/any-slug", "/fr/reservations/ANA-ABC123", "/fr/admin/products/00000000", "/fr/admin/products/new", "/fr/auth/callback"]) {
    const r = await get(p);
    check(`${p}: 200 on a direct request (and on refresh)`, r.status === 200 && (await r.text()).includes("<html"), r.status);
  }
  for (const [from, to] of [["/fr/login", "/fr/auth/login"], ["/fr/admin/sign-in", "/fr/auth/login?next=%2Fadmin"]]) {
    const r = await get(from);
    check(`${from}: 307 to ${to}`, r.status === 307 && r.headers.get("location")?.endsWith(to), `${r.status} ${r.headers.get("location")}`);
  }
  const missing = await get("/fr/definitely-not-a-page");
  check("an unknown page answers 404", missing.status === 404, missing.status);
  const soft = await get("/fr/products/definitely-not-a-product");
  console.log(`INFO  an unknown PRODUCT URL answers ${soft.status} (static hosting: the page then shows "not found" with noindex)`);
  const home = await get("/fr");
  const h = home.headers;
  check("security headers are served", /frame-ancestors 'none'/.test(h.get("content-security-policy") ?? "") && h.get("x-frame-options") === "DENY" && h.get("x-content-type-options") === "nosniff");
  if (API) check("the served policy allows this API", (h.get("content-security-policy") ?? "").includes(API));
  check("private pages are not stored", (await get("/fr/account")).headers.get("cache-control") === "private, no-store");
  const asset = (await home.text()).match(/\/_next\/static\/[^"\\]+\.js/)?.[0];
  const served = asset ? await get(asset) : null;
  check("hashed assets are served and immutable", served?.status === 200 && /immutable/.test(served.headers.get("cache-control") ?? ""), asset);
  check("the service worker is revalidated", /no-cache/.test((await get("/sw.js")).headers.get("cache-control") ?? ""));
}

if (siteArg) await checkSite(siteArg.replace(/\/$/, ""));
else {
  checkBuild();
  if (live) await checkLive();
}
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
