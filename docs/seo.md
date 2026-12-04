# Discoverability and client-rendered catalog

The storefront is a static Next.js export with page shells and static metadata. Every business datum (products, categories, price, stock, account context and staff data) is fetched by browser code from Spring Boot; no Next.js server is deployed.

## Configuration

| Variable | Meaning |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Public storefront origin used for canonical, hreflang, Open Graph, JSON-LD URLs, sitemap and robots |
| `NEXT_PUBLIC_API_BASE_URL` | Build-time public Spring Boot API origin used by browser requests and CSP `connect-src` |
| `NEXT_PUBLIC_ASSET_ORIGINS` | Image origins allowed by CSP |

## Rendering and metadata

| Route | Static output | Browser behavior |
|---|---|---|
| `/{fr,ht}` | Static page shell, organization and website JSON-LD | Fetches categories, latest products, category rails, wholesale products and pickup details |
| `/{locale}/products` and search | Static shell and locale/query metadata | Fetches category filters and the requested product page |
| `/{locale}/categories/<slug>` | One shell for every slug, generic title | Fetches the category and its products; sets the title, description, canonical/hreflang, Open Graph and breadcrumb JSON-LD from the API; localized not-found state with `noindex` for an unknown category |
| `/{locale}/products/<slug>` | One shell for every slug, generic title | Fetches product, category and related products; sets the title, description, canonical/hreflang, Open Graph, Product and breadcrumb JSON-LD from the API; localized not-found state with `noindex` if the API returns 404 |
| `/{locale}/info/<slug>` | Static content | No business API request |
| account, auth, admin, cart, reservations, payment | Static shell or client route gate; private pages are noindex | Client session/context gates protect personal display; Spring Boot authorizes every API operation |

## Sitemap (generated at build time)

With `NEXT_PUBLIC_SITE_URL` set, `next build` reads the **public** catalog from `NEXT_PUBLIC_API_BASE_URL` (categories, then every page of products; `lib/seo/build-catalog.ts`) and writes `sitemap.xml` with the home, catalog, information, category and product pages in both languages. No token is used and nothing runs after deployment.

- **It is a snapshot.** A new product or category appears at the next build; a removed one stays listed until then (its URL shows "not found" with `noindex`).
- **If the catalog cannot be read, the build fails** and the previous deployment stays live. The build machine must therefore reach the API. `SITEMAP_ALLOW_PARTIAL=true` publishes the fixed pages only.
- **Regeneration after catalog changes** needs a new build. In Cloudflare Pages: *Settings → Build → Add deploy hook* gives a URL that starts a build when it receives a POST. Call it by hand after catalog work, or on a schedule (for example a daily scheduled job). The URL needs no further authentication, so keep it secret. Pages' free plan allows 500 builds a month. No hook or schedule has been created.
- One sitemap file holds 50,000 URLs (25,000 products and categories in two languages); the build stops beyond that.

## Unknown URLs and HTTP status

| URL | Status | Page |
|---|---|---|
| Unknown page (`/fr/nothing`, unknown information page) | **404** | localized not-found page |
| Unknown product, category, reservation or admin record (`/fr/products/nothing`) | **200** | the route's shell, which then shows "not found" and adds `noindex` |

A real 404 for the second row is **not possible with this configuration**. The shell is reached through a 200 rewrite that must also serve products created after the build; `_redirects` cannot answer with status 404 ([Cloudflare Pages redirects](https://developers.cloudflare.com/pages/configuration/redirects/): "Rewrites (other status codes)" are not supported), redirects apply even when a file matches, and static hosting cannot ask the API whether a slug exists. The only static alternative, one rewrite per product known at build time, would make every newly created product a 404 until the next build, so it is not used. A request-time function would be needed; this architecture deliberately has none.

## Link previews (WhatsApp, Facebook, X)

Preview crawlers read the HTML and do not run JavaScript. For a product or category link they see the generic shell: title "Tous les produits · Ana Dépôt" (or "Boutique"), the store description, **no product name, price or photo**. The tags the browser adds (`lib/seo/head-tags.ts`) reach visitors and JavaScript-rendering search engines only.

**Possible future enhancement, not implemented: build-time product pages.** `generateStaticParams` would read the catalog at build and export one HTML file per product with its metadata and JSON-LD. Points to settle first: Pages applies rewrites before files, so each generated product needs its own exact rule (2,000 exact rules in total, about 130 already used, so a few hundred products in two languages) or a different URL scheme for the shell; each product costs several files per language against the 20,000-file limit; prices and availability in the HTML would be as old as the build; and every catalog change should trigger a build (deploy hook).

## What is in the initial HTML

| Page | In the HTML before any script runs |
|---|---|
| Home | title, description, canonical, Organization and WebSite JSON-LD, hero and steps text, header and footer. Categories and products arrive afterwards. |
| Information pages | title, canonical and the full text |
| Catalog `/products` | title, description, canonical; "loading" in place of the list |
| Product and category shells | generic title and description; no product text, no canonical |
| Cart, search, reservation, account, auth, admin | shells, `noindex` |

Search engines that render JavaScript can index products from the sitemap and the rendered page; rendering is usually later and less certain than reading HTML. Crawlers that do not render see no products.

## Caching and invalidation

- The service worker caches hashed assets, allow-listed public page shells and, for offline reading only, the public catalog GETs of the API (network first; a saved copy is used only when the network fails, is at most 24 h old, and the page says it is showing saved data). See `docs/pwa.md`.
- The browser shares a short-lived in-memory category-list request (60 seconds); failures are not cached. Product/search requests are not cached by the API hooks.
- Successful staff mutations invalidate the category response and increment a catalog revision so mounted catalog hooks refetch. This replaces the removed `/api/revalidate-catalog` server route. Direct API writes outside the browser can leave the shared category response until its TTL expires.
- Supabase identity, staff role and permissions are never inferred from cached catalog data; the API enforces authorization independently.

## Request cost and performance

Business requests are visible directly in Chrome Network. The home page may request categories, latest products, pickup/payment capabilities, wholesale products and up to three category rails; identical in-flight category reads share the same short-lived promise. A catalog page requests categories, the requested product page and category facets when a category is selected. Product details request the product, its category and related products.

Existing link-prefetch policies and admin GET coalescing are retained; all prefetching and caching were not disabled. Previous Lighthouse and RSC measurements predate this client-only migration and are not measurements of the current code. Request counts should be captured with the local browser suite before claiming a before/after improvement.

## Structured data

`lib/seo/jsonld.ts` builds Organization and WebSite (home, in the static HTML), and Product/Offer and BreadcrumbList (product and category pages, added by the browser from the API answer).

## Verification

`npm test` covers metadata/sitemap helpers and catalog/cache behavior. Browser journeys run with the local API/Supabase test environment; no hosted deployment or search-engine indexing is asserted by unit tests. Haitian Creole metadata and customer-facing strings still need native-speaker review.
