/*
 * Cache policy of the service worker: PURE functions only (no `self`, no `caches`, no `fetch`), so they are unit-tested in Node (`policy.test.ts`)
 * and concatenated in front of `sw.js` at build time by `vite/plugins.ts`. Plain classic-script JavaScript on purpose: a service worker is not bundled.
 *
 * The single most important property: a response is only ever cached when this file says so, and it says so ONLY for
 *   - hashed build assets,
 *   - public storefront pages (an ALLOW-list of paths, everything else is treated as private),
 *   - images,
 *   - public CATALOG reads of the configured API (an ALLOW-list of anonymous GET paths: products, product details, categories), kept for offline
 *     reading for at most CATALOG_MAX_AGE_MS and never treated as current (see `catalogFreshness`, docs/pwa.md "Offline catalog").
 * Staff pages (/admin), account, auth, reservation creation/tracking, every request carrying credentials, Supabase traffic and every non-GET
 * request are never cached and never served from a cache.
 */
(function (root) {
  "use strict";

  var LOCALES = ["fr", "ht"];
  var DEFAULT_LOCALE = "fr";

  /** Path segments (after the locale) that are private or transactional: never cached, never served offline. */
  var PRIVATE_SEGMENTS = ["admin", "account", "auth", "reserve", "reservations", "payment"];

  /** Public pages that may be kept for offline reading (after the locale): home, catalog, product, cart, search, info pages. The bare `/` (the manifest's start_url, redirected to a language by the app) is allowed so an installed app can open offline; the redirect itself is never stored, `fallbackKeys` answers from the saved language home. */
  var PUBLIC_PAGE = /^(\/|\/(fr|ht)(\/(products(\/[^/]+)?|categories\/[^/]+|cart|search|info\/[^/]+))?\/?)$/;

  /**
   * Public catalog reads of the API that may be kept for offline reading (path only; the API origin is checked separately).
   * Products (listing, search, one product by id or slug) and categories (list, one category). Nothing else of the API: not pickup, payment
   * options, reservations, lookups, the account, uploads or the administration. One path segment per id/slug: `/products/x/y` is not allowed.
   */
  var CATALOG_PATH = /^\/api\/v1\/(products(\/[A-Za-z0-9._~%-]+)?|categories(\/[A-Za-z0-9._~%-]+)?)$/;
  /** Age limits of a saved catalog answer. Never served while the network answers; after the limit it is never served at all. */
  var CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;
  /** Response header the worker adds to a saved catalog answer: when it was received from the API (epoch ms). */
  var CACHED_AT_HEADER = "x-ana-cached-at";

  /** The offline notice and its two helper files: precached at install, always answered from the cache. */
  var SHELL_FILES = ["/offline", "/offline.css", "/offline.js"]; // "/offline" is public/offline.html (the host serves it without the extension)

  /** Kinds of cache. Every cache is named `ana-<version>-<kind>`; `PRIVATE_KINDS` are emptied when a session ends. */
  var KINDS = ["shell", "static", "pages", "images", "api"];
  var PRIVATE_KINDS = ["pages", "api"];
  var PREFIX = "ana-";
  var MAX_ENTRIES = { shell: 20, static: 250, pages: 40, images: 80, api: 120 };
  var NETWORK_TIMEOUT_MS = 4000;

  function cacheName(version, kind) { return PREFIX + version + "-" + kind; }
  /** True for a cache of this app that belongs to another (older) version: deleted on activation. */
  function isObsoleteCache(name, version) { return name.indexOf(PREFIX) === 0 && name.indexOf(PREFIX + version + "-") !== 0; }

  function localeOf(pathname) {
    var m = /^\/(fr|ht)(\/|$)/.exec(pathname);
    return m ? m[1] : null;
  }
  /** Path without the locale prefix ("/fr/admin/x" -> "/admin/x"; "/fr" -> "/"). */
  function pathWithoutLocale(pathname) {
    var loc = localeOf(pathname);
    if (!loc) return pathname;
    var rest = pathname.slice(loc.length + 1);
    return rest === "" ? "/" : rest;
  }
  function isPrivatePath(pathname) {
    var rest = pathWithoutLocale(pathname);
    var first = rest.split("/")[1] || "";
    return PRIVATE_SEGMENTS.indexOf(first) !== -1;
  }
  function isPublicPage(pathname) { return PUBLIC_PAGE.test(pathname); }
  function isCatalogPath(pathname) { return CATALOG_PATH.test(pathname); }

  /**
   * Decides what the worker does with a request.
   *   input: { url, method, mode, destination, hasAuthorization, hasRange, origin (of the app), assetOrigins (array, may be empty), apiOrigin (VITE_API_BASE_URL's origin, may be empty) }
   *   output: "bypass"   -> not intercepted at all (the browser handles it; nothing cached)
   *           "static"   -> hashed build asset: cache-first
   *           "page"     -> public storefront page: network-first with timeout, cached copy offline
   *           "shell"    -> the offline notice files: cache-first
   *           "private-page" -> navigation that must always hit the network; offline it gets the offline notice, never a cached copy
   *           "image"    -> image: stale-while-revalidate
   *           "api"  -> anonymous public catalog read of the API: network first, a saved copy (≤ 24 h) only when the network fails or is slow
   */
  function classify(r) {
    if (r.method !== "GET") return "bypass";
    if (r.hasAuthorization || r.hasRange) return "bypass";
    var u;
    try { u = new URL(r.url); } catch { return "bypass"; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return "bypass";

    if (u.origin !== r.origin) {
      if (r.apiOrigin && u.origin === r.apiOrigin && isCatalogPath(u.pathname)) return "api"; // GET, no credentials, no range: checked above
      if (r.destination === "image") {
        var allowed = r.assetOrigins && r.assetOrigins.length ? r.assetOrigins.indexOf(u.origin) !== -1 : true;
        return allowed ? "image" : "bypass";
      }
      return "bypass"; // the rest of the Spring Boot API, Supabase auth, and anything else cross-origin
    }

    var p = u.pathname;
    if (p === "/sw.js") return "bypass";
    if (SHELL_FILES.indexOf(p) !== -1) return "shell";
    if (p.indexOf("/assets/") === 0) return "static"; // Vite's content-hashed build output (JS, CSS, fonts)
    if (p.indexOf("/api/v1/") === 0) return "bypass";
    if (p.indexOf("/api/") === 0) return "bypass";
    if (r.mode === "navigate") {
      if (isPrivatePath(p)) return "private-page";
      return isPublicPage(p) ? "page" : "private-page"; // unknown pages are treated as private: safe by default
    }
    if (r.destination === "image" && (p.indexOf("/sample/") === 0 || p.indexOf("/icons/") === 0)) return "image";
    return "bypass"; // same-origin fetch(), the manifest, robots/sitemap and any other file: always live
  }

  /**
   * May this response be stored? `kind` is the class from `classify`.
   *   input: { kind, status, type ("basic" | "cors" | "opaque" | …), redirected, cacheControl, contentType }
   * Pages and catalog JSON must be real 200 answers (never opaque, never a redirect result); catalog answers must be JSON. Catalog JSON from the API
   * ignores `no-store`: Spring Security adds it to every response, so honouring it would make offline reading impossible; safety comes from the
   * allow-lists above (origin, path, method, no Authorization), not from that header. Everything else must not carry `no-store`.
   */
  function isCacheable(r) {
    if (r.kind === "bypass" || r.kind === "private-page") return false;
    if (r.kind === "image") {
      if (r.type === "opaque") return true; // <img> cross-origin without CORS: cannot be inspected, cannot contain JSON/HTML we would serve as data
      return r.status === 200;
    }
    if (r.type === "opaque" || r.type === "error") return false;
    if (r.status !== 200) return false;
    if (r.kind === "page") return !r.redirected;
    if (r.kind === "api") return !r.redirected && /^application\/json\b/i.test(r.contentType || ""); // never an error body (problem+json) or HTML
    if (r.kind === "shell") return true;
    if (r.kind === "static") return !/no-store/i.test(r.cacheControl || "");
    return false;
  }

  /**
   * How a saved catalog answer may be used, from the time it was received (`cachedAt`, epoch ms) and now:
   *   "stale"   -> may be shown ONLY when the network fails or is slow, always labelled as saved data, never as current stock or price;
   *   "expired" -> older than CATALOG_MAX_AGE_MS (or a time from the future / unreadable): never shown, the network decides.
   * There is no "fresh" state on purpose: while the API answers, its answer is used, so a saved price or stock level is never presented as current.
   */
  function catalogFreshness(cachedAt, now) {
    var t = Number(cachedAt);
    if (!isFinite(t) || t <= 0 || t > now + 60 * 1000) return "expired";
    return now - t <= CATALOG_MAX_AGE_MS ? "stale" : "expired";
  }

  /**
   * The saved catalog answers that make an offline product or category PAGE readable (the SPA reads its data from the API, not from the HTML):
   * `/fr/products/x` -> the API's `/api/v1/products/x`; `/ht/categories/y` -> `/api/v1/categories/y`. Any other page -> [] (it needs its own saved copy).
   */
  function catalogKeysForPage(pageUrl, apiOrigin) {
    if (!apiOrigin) return [];
    var u;
    try { u = new URL(pageUrl); } catch { return []; }
    var m = /^\/(fr|ht)\/(products|categories)\/([^/]+)\/?$/.exec(u.pathname);
    return m ? [apiOrigin + "/api/v1/" + m[2] + "/" + m[3]] : [];
  }

  /** Cache key for a page request: the URL without its fragment. */
  function keyOf(url) { var u = new URL(url); u.hash = ""; return u.toString(); }

  /**
   * Cached pages to try, in order, when a navigation fails. A bare path ("/", "/cart") has no language: try the visitor's language first.
   * (A navigation to a locale path only ever falls back to ITSELF.)
   */
  function fallbackKeys(url, acceptLanguage) {
    var u = new URL(url);
    if (localeOf(u.pathname)) return [keyOf(url)];
    var preferred = /(^|[,;\s])ht\b/i.test(acceptLanguage || "") && !/(^|[,;\s])fr\b/i.test(acceptLanguage || "") ? "ht" : DEFAULT_LOCALE;
    var order = [preferred].concat(LOCALES.filter(function (l) { return l !== preferred; }));
    return order.map(function (l) {
      var c = new URL(u.toString());
      c.pathname = "/" + l + (u.pathname === "/" ? "" : u.pathname);
      return c.toString();
    });
  }

  /** `/assets/...` URLs (Vite's hashed build output) mentioned in an HTML document (scripts, stylesheets, modulepreloads), de-duplicated. */
  function extractStaticUrls(html) {
    var out = [];
    var re = /\/assets\/[A-Za-z0-9_\-.~%/]+\.(?:js|css|woff2)/g;
    var m;
    while ((m = re.exec(html))) if (out.indexOf(m[0]) === -1) out.push(m[0]);
    return out;
  }

  /** Which of the cache kinds hold nothing private by construction but are still emptied on sign-out (see PRIVATE_KINDS). */
  function purgeNames(version) { return PRIVATE_KINDS.map(function (k) { return cacheName(version, k); }); }

  var api = {
    SHELL_FILES: SHELL_FILES, LOCALES: LOCALES, KINDS: KINDS, PRIVATE_KINDS: PRIVATE_KINDS, MAX_ENTRIES: MAX_ENTRIES, NETWORK_TIMEOUT_MS: NETWORK_TIMEOUT_MS,
    CATALOG_MAX_AGE_MS: CATALOG_MAX_AGE_MS, CACHED_AT_HEADER: CACHED_AT_HEADER,
    cacheName: cacheName, isObsoleteCache: isObsoleteCache, localeOf: localeOf, isPrivatePath: isPrivatePath, isPublicPage: isPublicPage, isCatalogPath: isCatalogPath,
    classify: classify, isCacheable: isCacheable, catalogFreshness: catalogFreshness, catalogKeysForPage: catalogKeysForPage,
    keyOf: keyOf, fallbackKeys: fallbackKeys, extractStaticUrls: extractStaticUrls, purgeNames: purgeNames,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AnaPolicy = api;
})(typeof self !== "undefined" ? self : this);
