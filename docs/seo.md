# Discoverability (static SPA)

The site is a static single-page app. Business data (products, categories, prices, stock, account and staff data) is fetched by the **browser** from Spring Boot; nothing
on the site's origin calls the API at request time. Discoverability therefore comes from two layers:

1. **Build-time prerendered heads** (`vite/prerender-entry.ts`, written by `vite/plugins.ts`): every public page gets its own HTML file with the real `<title>`, description,
   canonical, Open Graph/Twitter tags and JSON-LD (one address per page, so no `hreflang`; the prerendered text is English, the fallback language), so crawlers and link previews that do not run JavaScript see them. Product and
   category pages are included when the **public** API is readable at build time (`PRERENDER_CATALOG=auto|required|off`); `auto` skips them with a warning otherwise.
2. **Run-time `<Seo>`** (`components/seo/seo.tsx`): after navigation the app replaces the same `data-seo` head tags. Levels avoid flicker: 0 = layout default, 1 = page,
   2 = data-driven (product/category from the API). Exactly one `<title>` and one canonical at any time (tested in `seo.test.tsx` and `e2e/spa/seo-pwa.spec.ts`).

## Configuration

| Variable | Meaning |
|---|---|
| `VITE_SITE_URL` | Public storefront origin used for canonical, Open Graph, JSON-LD URLs, sitemap and robots. Unset = no absolute URLs and no sitemap (never guessed) |
| `VITE_API_BASE_URL` | Build-time public Spring Boot API origin used by browser requests, CSP `connect-src` and build-time prerendering of the catalog |
| `VITE_ASSET_ORIGINS` | Image origins allowed by CSP |
| `PRERENDER_CATALOG` | build only: `auto` (default), `required` (fail the build if the catalog cannot be read), `off` |

## Rendering and metadata

| Route | Static HTML (before JavaScript) | Browser behavior |
|---|---|---|
| `/{fr,ht}` | prerendered: title, description, Organization + WebSite JSON-LD | Fetches categories, latest products, category rails, wholesale products and pickup details |
| `/products` and search | prerendered catalog head | Fetches category filters and the requested product page |
| `/categories/<slug>` | prerendered category head when the catalog was readable at build time, otherwise the generic shell | Fetches the category and its products; `<Seo level=2>` sets name/description/image; an unknown category shows the localized not-found view with `noindex` |
| `/products/<slug>` | prerendered product head (title, description, shareable image, `og:type=product`, Product + BreadcrumbList JSON-LD) when readable at build time | `<Seo level=2>` from the API answer (`lib/seo/pages.ts#productPageSeo`, same function as the prerender); a 404 shows the not-found view with `noindex` |
| `/info/<slug>` | prerendered | No business API request |
| account, auth, admin, reserve, reservations, payment, cart, search, embed (`PRIVATE_PATHS`, `lib/seo/head.ts`) | the shell with the HTTP header `X-Robots-Tag: noindex, nofollow` (generated in `_headers` by `lib/security/headers.ts`, so crawlers that do not run JavaScript see it too); admin/account/auth/reservations/payment also `Cache-Control: private, no-store` (`PRIVATE_PAGE_PREFIXES`); reserve/cart/search/embed keep normal revalidation (the shell holds no personal data) | `<Seo noindex>`; client gates protect personal display; Spring Boot authorizes every API operation |
| unknown path under a language | `fr/404.html` / `ht/404.html` with **HTTP 404**, `noindex`, correct `lang` | the app's localized not-found view |

A product or category created after the build is still fully usable and gets its head at run time; only non-JavaScript crawlers see the generic shell until the next
build. A deleted product's prerendered page keeps its head until the next build, but the app shows the not-found view with `noindex`. Rebuild (or redeploy) to refresh.
### Unknown product URLs (accepted limitation, F1)
A product slug that never existed at build time is served the generic shell with **HTTP 200** (a static host cannot ask the API); the app then shows the not-found view with `noindex`, so JavaScript crawlers see a soft 404. A real 404 status for such URLs would need a server or edge function, which this architecture excludes (owner decision 2026-12-08: keep the static SPA, no SSR).

What such a URL still guarantees (verified on the local full stack, fr + ht, `docs/migration/report.md` F1):
- the served HTML is the generic shell: title "Ana Dépôt" only, no description, canonical, Open Graph product data or JSON-LD;
- once rendered: the localized not-found view ("Page introuvable" / "Nou pa jwenn paj sa a", `lang` set) with a way back to the catalog, `<meta name="robots" content="noindex, follow">`, no canonical, no JSON-LD, `og:type` `website` (never `product`), no `og:image`, no description;
- the URL is never in `sitemap.xml` (the sitemap lists only slugs the API returned at build time).
Tests: `e2e/spa/routing.spec.ts` ("an unknown product shows the localized not-found view…", stubbed API) and `e2e/storefront/public-surface.mjs` section 10 (real API).

`og:image`/`twitter:image` are emitted only for **https** image URLs (`shareable()`): a local stack with http MinIO images therefore has no image tags; production R2 URLs are https.

`/sitemap.xml` lists the stable storefront and information pages, plus the category and product URLs read at build time. `/robots.txt` disallows private sections and `/api/`.

## Caching and invalidation

- The service worker caches hashed assets and allow-listed public page shells. It bypasses every API URL, including public catalog GETs, so cached API data cannot hide errors or stale prices/availability.
- Data requests go through TanStack Query (`core/query/query-client.ts`, `lib/api/use-resource.ts`); the category list is additionally shared for a short time in memory (`lib/api/catalog-cache.ts`); failures are not cached.
- Successful staff mutations invalidate the category response and increment a catalog revision so mounted catalog hooks refetch. (There is no server-side page cache to revalidate.) Direct API writes outside the browser can leave the shared category response until its TTL expires.
- Supabase identity, staff role and permissions are never inferred from cached catalog data; the API enforces authorization independently.

## Request cost and performance

Business requests are visible directly in Chrome Network. The home page may request categories, latest products, pickup/payment capabilities, wholesale products and up to three category rails; identical in-flight category reads share the same short-lived promise. A catalog page requests categories, the requested product page and category facets when a category is selected. Product details request the product, its category and related products.

Link-prefetch policies and admin GET coalescing are retained. Page weight before/after the Vite migration (`npm run perf:page-weight`): `docs/migration/report.md`.

## Structured data

`lib/seo/jsonld.ts`: Organization and WebSite (home), BreadcrumbList, and Product on product pages: one Offer per currency (HTG/USD as the API states them, never converted; an `AggregateOffer` when variants have their own prices).
Category pages carry a BreadcrumbList.

## Verification

`npm test` covers the head builder, `<Seo>`, sitemap helpers and catalog/cache behavior; `e2e/spa/seo-pwa.spec.ts` checks the prerendered heads, robots and sitemap on the static host; `scripts/cf-smoke.mjs` checks status codes and headers. Browser journeys run with the local API/Supabase test environment; no hosted deployment or search-engine indexing is asserted by unit tests. Haitian Creole metadata and customer-facing strings still need native-speaker review.
