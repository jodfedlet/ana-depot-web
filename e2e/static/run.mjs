/**
 * STATIC DEPLOYMENT browser suite (Chromium): the built `out/` served by the Cloudflare Pages emulator, with NO backend. The API and Supabase are answered by
 * Playwright route handlers (MOCKED): this proves what the static host and the browser application do on their own — routing, redirects, headers, direct
 * access, refresh, client-side navigation, history, not-found pages and the head of product pages. It is not evidence about the real API or Supabase.
 *
 *   NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8086 NEXT_PUBLIC_SITE_URL=http://shop.example SITEMAP_ALLOW_PARTIAL=true npm run build   (an https site requires an https API)
 *   npx wrangler pages dev out --ip 127.0.0.1 --port 3100
 *   WEB_URL=http://127.0.0.1:3100 API_URL=http://127.0.0.1:8086 SITE_URL=http://shop.example npm run e2e:static
 *
 * SITE_URL is optional: set it to the build's NEXT_PUBLIC_SITE_URL to also check canonical URLs.
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";

import { assertLocalUrls, assertLocalWeb } from "../../scripts/e2e-target-guard.mjs";
assertLocalWeb();
assertLocalUrls(process.env, ["API_URL"]);
const WEB = process.env.WEB_URL.replace(/\/$/, "");
const API = process.env.API_URL.replace(/\/$/, "");
const SITE = process.env.SITE_URL?.replace(/\/$/, "");

const results = [];
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  STATIC: ${name}${extra !== "" ? `  [${String(extra).replace(/\s+/g, " ").slice(0, 200)}]` : ""}`); };
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script error`, false, e.message.split("\n")[0]); } };

const pw = `${os.homedir()}/.cache/ms-playwright`;
const exe = process.env.CHROMIUM_PATH ?? `${pw}/${fs.readdirSync(pw).find((d) => d.startsWith("chromium-"))}/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });

// ---- a tiny catalog, in the API's wire format -----------------------------------------------------------------------------------------------
const product = (slug, name) => ({ id: `id-${slug}`, sku: slug, slug, categoryId: "c-maison", categorySlug: "maison", name: { fr: name, ht: `${name} ht` }, description: { fr: `Description ${name}`, ht: "d" }, brand: null, sellingUnit: "UNIT", unitNote: {}, prices: [{ currency: "HTG", retailPrice: "100.00", salePrice: null, minOrderQuantity: 1, wholesaleEnabled: false, wholesaleTiers: [] }], variants: [], images: [], attributes: [], availability: "IN_STOCK", availableQuantity: 5, createdAt: "2026-01-01T00:00:00Z" });
const products = [product("alpha", "Produit Alpha"), product("beta", "Produit Beta")];
const categories = [{ id: "c-maison", slug: "maison", name: { fr: "Maison", ht: "Kay" }, description: {}, imageUrl: null, displayOrder: 1, productCount: 2, attributes: [] }];
const pageOf = (items) => ({ items, page: 0, size: 12, totalItems: items.length, totalPages: 1 });
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };

async function open(path, { locale = "fr-FR", cookies = [] } = {}) {
  const context = await browser.newContext({ serviceWorkers: "block", locale, viewport: { width: 1280, height: 900 } });
  if (cookies.length) await context.addCookies(cookies);
  const state = { errors: [], documents: [], missing: [], apiOrigins: new Set() };
  await context.route("**/auth/v1/**", (r) => r.fulfill({ json: { external: { email: true }, disable_signup: false }, headers: CORS }));
  await context.route(`${API}/**`, (r) => {
    const url = new URL(r.request().url());
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    const path_ = url.pathname.replace("/api/v1", "");
    const json = (body) => r.fulfill({ json: body, headers: CORS });
    const notFound = () => r.fulfill({ status: 404, json: { code: "not_found" }, headers: CORS });
    if (path_ === "/categories") return json(categories);
    if (path_.startsWith("/categories/")) { const c = categories.find((x) => x.slug === path_.split("/")[2]); return c ? json(c) : notFound(); }
    if (path_ === "/products" || path_ === "/products/search") return json(pageOf(products));
    if (path_.startsWith("/products/")) { const p = products.find((x) => x.slug === path_.split("/")[2]); return p ? json(p) : notFound(); }
    return notFound();
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => state.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) state.errors.push(m.text()); });
  page.on("request", (r) => { if (r.resourceType() === "document") state.documents.push(r.url()); if (new URL(r.url()).pathname.startsWith("/api/")) state.apiOrigins.add(new URL(r.url()).origin); });
  page.on("response", (r) => { if (r.url().startsWith(WEB) && r.status() >= 400) state.missing.push(`${r.status()} ${r.url()}`); });
  const response = await page.goto(`${WEB}${path}`);
  await page.waitForLoadState("networkidle");
  return { context, page, state, response };
}
const path_ = (page) => { const u = new URL(page.url()); return `${u.pathname}${u.search}`; };
const heading = async (page, expected) => { await page.getByRole("heading", { level: 1, name: expected }).waitFor({ timeout: 8000 }).catch(() => {}); return (await page.locator("h1").allInnerTexts()).join(" / "); };

// 1. Direct access and refresh of every kind of route
await run("direct access", async () => {
  const routes = ["", "/products", "/products/alpha", "/categories/maison", "/search?q=alpha", "/cart", "/reserve", "/reservations", "/reservations/ANA-ABC123", "/reserve/confirmation/ANA-ABC123", "/info/pickup", "/auth/login", "/auth/sign-up", "/auth/forgot-password", "/auth/update-password", "/embed/catalog", "/payment/return", "/payment/cancelled"];
  for (const locale of ["fr", "ht"]) {
    for (const route of routes) {
      const { context, page, state, response } = await open(`/${locale}${route}`);
      const first = response.status();
      const again = await page.reload();
      await page.waitForLoadState("networkidle");
      check(`/${locale}${route}: 200 on direct access and refresh, URL kept, no error, no missing asset`, first === 200 && again.status() === 200 && path_(page) === `/${locale}${route}` && state.errors.length === 0 && state.missing.length === 0, [first, path_(page), ...state.errors, ...state.missing].join(" | "));
      check(`/${locale}${route}: business requests go to the API origin only`, [...state.apiOrigins].every((o) => o === new URL(API).origin), [...state.apiOrigins].join(","));
      await context.close();
    }
  }
});

// 2. Client-side navigation: no new document, the right record, history
await run("navigation", async () => {
  const { context, page, state } = await open("/fr/products");
  const go = async (selector, expectedPath, expectedHeading, label) => {
    await page.locator(selector).first().click();
    await page.waitForURL(`${WEB}${expectedPath}`, { timeout: 8000 }).catch(() => {});
    const h1 = await heading(page, expectedHeading);
    check(`${label}: client-side, shows ${expectedHeading}`, state.documents.length === 1 && path_(page) === expectedPath && h1 === expectedHeading, `${path_(page)} h1=${h1} documents=${state.documents.length}`);
  };
  await go('main a[href="/fr/products/alpha"]', "/fr/products/alpha", "Produit Alpha", "catalog -> product");
  await page.waitForFunction(() => document.title.startsWith("Produit Alpha"), null, { timeout: 5000 }).catch(() => {});
  check("a product page is titled with the product", (await page.title()) === "Produit Alpha · Ana Dépôt", await page.title());
  const ld = await page.locator('head script[type="application/ld+json"]').allTextContents();
  check("a product page carries Product structured data", ld.some((t) => t.includes('"@type":"Product"') && t.includes("Produit Alpha")), ld.length);
  if (SITE) check("the canonical URL is the product's own", (await page.locator('link[rel="canonical"]').getAttribute("href")) === `${SITE}/fr/products/alpha`);
  await go('a[href="/fr/products/beta"]', "/fr/products/beta", "Produit Beta", "product -> related product (same route, other slug)");
  await page.goBack(); check("back shows the previous product", (await heading(page, "Produit Alpha")) === "Produit Alpha" && state.documents.length === 1);
  await page.goForward(); check("forward shows the next product", (await heading(page, "Produit Beta")) === "Produit Beta" && state.documents.length === 1);
  await go('main a[href="/fr/categories/maison"]', "/fr/categories/maison", "Maison", "breadcrumb -> category");
  await go('header a[href="/fr/products"]', "/fr/products", "Tous les produits", "header -> catalog");
  await page.waitForFunction(() => document.title.startsWith("Tous les produits"), null, { timeout: 5000 }).catch(() => {});
  check("the catalog gets its own title back", (await page.title()) === "Tous les produits · Ana Dépôt", await page.title());
  check("leaving a product removes its structured data", (await page.locator('head script[type="application/ld+json"]').count()) === 0);
  // the language switch keeps the record and the query
  await page.locator('main a[href="/fr/products/alpha"]').first().click();
  await heading(page, "Produit Alpha");
  await page.locator("header").getByRole("group", { name: /Langue/ }).getByRole("button", { name: /Kreyòl/ }).first().click();
  await page.waitForURL(`${WEB}/ht/products/alpha`, { timeout: 8000 }).catch(() => {});
  check("language switch on a product page: same product, in Creole", path_(page) === "/ht/products/alpha" && (await heading(page, "Produit Alpha ht")) === "Produit Alpha ht", path_(page));
  check("no console error while navigating", state.errors.length === 0 && state.missing.length === 0, [...state.errors, ...state.missing].join(" | "));
  await context.close();
});

// 3. Not found
await run("not found", async () => {
  for (const [route, text] of [["/fr/nothing-here", "Page introuvable"], ["/ht/info/nothing", "Nou pa jwenn paj sa a"]]) {
    const { context, page, response } = await open(route);
    check(`${route}: real 404 with the localized page`, response.status() === 404 && (await page.locator("body").innerText()).includes(text), response.status());
    await context.close();
  }
  for (const route of ["/fr/products/nothing", "/fr/categories/nothing"]) {
    const { context, page } = await open(route);
    await page.getByText("Page introuvable").first().waitFor({ timeout: 8000 }).catch(() => {});
    check(`${route}: the API's "not found" is shown and kept out of search results`, (await page.locator("body").innerText()).includes("Page introuvable") && (await page.locator('meta[name="robots"]').evaluateAll((n) => n.some((m) => m.content.includes("noindex")))));
    await context.close();
  }
});

// 3b. An API failure is not "not found": nothing is declared missing or removed from search results because the API is down
await run("api failure", async () => {
  const { context, page } = await open("/fr");
  await context.route(`${API}/api/v1/products/**`, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: CORS }) : r.fulfill({ status: 503, json: { code: "storage_unavailable" }, headers: CORS })));
  await page.goto(`${WEB}/fr/products/alpha`);
  await page.getByRole("button", { name: /Réessayer/ }).first().waitFor({ timeout: 20000 }).catch(() => {}); // the client retries a failed read before it gives up
  const text = await page.locator("body").innerText();
  const noindex = await page.locator('meta[name="robots"]').evaluateAll((n) => n.some((m) => m.content.includes("noindex")));
  check("a failing API shows a retryable error, not \"not found\", and does not ask search engines to drop the page", !text.includes("Page introuvable") && /Réessayer/.test(text) && !noindex, `${noindex} ${text.replace(/\s+/g, " ").slice(0, 160)}`);
  await context.close();
});

// 4. URLs without a language, and the removed authentication URLs
await run("redirects", async () => {
  const cases = [
    ["/", {}, "/fr"], ["/", { locale: "ht-HT" }, "/ht"], ["/products?q=alpha", {}, "/fr/products?q=alpha"], ["/products/alpha", { locale: "ht-HT" }, "/ht/products/alpha"],
    ["/cart", { cookies: [{ name: "ana_locale", value: "ht", url: WEB }] }, "/ht/cart"],
    ["/login", {}, "/fr/auth/login"], ["/fr/register", {}, "/fr/auth/sign-up"], ["/ht/forgot-password", {}, "/ht/auth/forgot-password"], ["/admin/sign-in", {}, "/fr/auth/login?next=%2Fadmin"],
  ];
  for (const [from, options, to] of cases) {
    const { context, page } = await open(from, options);
    await page.waitForURL(`${WEB}${to}`, { timeout: 8000 }).catch(() => {});
    check(`${from}${options.locale ? ` (${options.locale})` : options.cookies ? " (saved language)" : ""} -> ${to}`, path_(page) === to, path_(page));
    await context.close();
  }
  for (const [from, to] of [["/fr/login", "/fr/auth/login"], ["/fr/admin/sign-in", "/fr/auth/login?next=%2Fadmin"], ["/ht/verify-email", "/ht/auth/login"]]) {
    const res = await fetch(`${WEB}${from}`, { redirect: "manual" });
    check(`${from} is an HTTP 307 to ${to}`, res.status === 307 && res.headers.get("location")?.endsWith(to), `${res.status} ${res.headers.get("location")}`);
  }
});

// 5. Protected areas show nothing to a guest
await run("protected", async () => {
  for (const [route, target] of [["/fr/account", "/fr/auth/login?next=%2Faccount"], ["/ht/account/profile", "/ht/auth/login?next=%2Faccount"], ["/fr/admin", "/fr/auth/login?next=%2Fadmin"], ["/fr/admin/products/p1", "/fr/auth/login?next=%2Fadmin"], ["/ht/admin/reservations/ANA-1", "/ht/auth/login?next=%2Fadmin"]]) {
    const { context, page, state } = await open(route);
    await page.waitForURL(`${WEB}${target}`, { timeout: 8000 }).catch(() => {});
    check(`guest: ${route} -> sign-in`, path_(page) === target && ![...state.apiOrigins].some((o) => o !== new URL(API).origin), path_(page));
    await context.close();
  }
});

// 6. Headers of the static host
await run("headers", async () => {
  const head = async (p) => (await fetch(`${WEB}${p}`, { redirect: "manual" })).headers;
  for (const p of ["/fr", "/fr/products/alpha", "/ht/admin", "/fr/nothing-here", "/products"]) {
    const h = await head(p);
    check(`${p}: policy, unframeable, nosniff`, /frame-ancestors 'none'/.test(h.get("content-security-policy") ?? "") && /(^|; )frame-src blob:(;|$)/.test(h.get("content-security-policy") ?? "") && h.get("x-frame-options") === "DENY" && h.get("x-content-type-options") === "nosniff");
    check(`${p}: the policy allows the API origin`, (h.get("content-security-policy") ?? "").includes(new URL(API).origin));
  }
  const embed = await head("/fr/embed/catalog");
  check("embed pages: framed by 'self' only (one policy), no X-Frame-Options", /frame-ancestors 'self'/.test(embed.get("content-security-policy") ?? "") && !/frame-ancestors 'none'/.test(embed.get("content-security-policy") ?? "") && !embed.get("x-frame-options"), embed.get("content-security-policy")?.slice(-80));
  for (const p of ["/fr/account", "/ht/admin/products/p1", "/fr/auth/callback", "/fr/reservations/ANA-1", "/fr/payment/return"]) check(`${p}: private, no-store`, (await head(p)).get("cache-control") === "private, no-store", (await head(p)).get("cache-control"));
  const sw = await head("/sw.js");
  check("/sw.js is revalidated and may control the whole origin", /no-cache/.test(sw.get("cache-control") ?? "") && sw.get("service-worker-allowed") === "/");
  const html = await (await fetch(`${WEB}/fr`)).text();
  const asset = html.match(/\/_next\/static\/[^"\\]+\.js/)?.[0];
  check("hashed assets are immutable", /immutable/.test((await head(asset)).get("cache-control") ?? ""), asset);
});

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\nSTATIC: ${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
