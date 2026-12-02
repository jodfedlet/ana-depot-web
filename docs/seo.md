# Discoverability and client-rendered catalog

The storefront keeps Next.js page shells and static metadata, while every business datum (products, categories, price, stock, account context and staff data) is fetched by browser code from Spring Boot.
The Next.js server does not call the business API.

## Configuration

| Variable | Meaning |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Public storefront origin used for canonical, hreflang, Open Graph, JSON-LD URLs, sitemap and robots |
| `NEXT_PUBLIC_API_BASE_URL` | Build-time public Spring Boot API origin used by browser requests and CSP `connect-src` |
| `NEXT_PUBLIC_ASSET_ORIGINS` | Image origins allowed by CSP |

## Rendering and metadata

| Route | Server output | Browser behavior |
|---|---|---|
| `/{fr,ht}` | Static page shell, organization and website JSON-LD | Fetches categories, latest products, category rails, wholesale products and pickup details |
| `/{locale}/products` and search | Static shell and locale/query metadata | Fetches category filters and the requested product page |
| `/{locale}/categories/<slug>` | Static shell with generic storefront metadata | Fetches the category and its products; renders the localized not-found state if the API returns 404 |
| `/{locale}/products/<slug>` | Static shell with generic product metadata | Fetches product, category and related products; renders the localized not-found state if the API returns 404 |
| `/{locale}/info/<slug>` | Static content | No business API request |
| account, auth, admin, cart, reservations, payment | Static shell or client route gate; private pages are noindex | Client session/context gates protect personal display; Spring Boot authorizes every API operation |

Product/category metadata cannot contain API data without violating the client-only architecture. Their title and description are generic; product/category JSON-LD is not emitted. Unknown product/category paths return the page shell with HTTP 200, then show the API's 404 state after hydration rather than returning an HTTP 404. These are deliberate SEO trade-offs of removing server-side business API calls.

`/sitemap.xml` includes stable storefront and information pages only. It omits product and category URLs because the sitemap is generated on the Next.js server and must not fetch business data. A future catalog sitemap needs a generation source that does not make request-time API calls from the frontend server.

## Caching and invalidation

- The service worker caches hashed assets and allow-listed public page shells. It bypasses every API URL, including public catalog GETs, so cached API data cannot hide errors or stale prices/availability.
- The browser shares a short-lived in-memory category-list request (60 seconds); failures are not cached. Product/search requests are not cached by the API hooks.
- Successful staff mutations invalidate the category response and increment a catalog revision so mounted catalog hooks refetch. This replaces the removed `/api/revalidate-catalog` server route. Direct API writes outside the browser can leave the shared category response until its TTL expires.
- Supabase identity, staff role and permissions are never inferred from cached catalog data; the API enforces authorization independently.

## Request cost and performance

Business requests are visible directly in Chrome Network. The home page may request categories, latest products, pickup/payment capabilities, wholesale products and up to three category rails; identical in-flight category reads share the same short-lived promise. A catalog page requests categories, the requested product page and category facets when a category is selected. Product details request the product, its category and related products.

Existing link-prefetch policies and admin GET coalescing are retained; all prefetching and caching were not disabled. Previous Lighthouse and RSC measurements predate this client-only migration and are not measurements of the current code. Request counts should be captured with the local browser suite before claiming a before/after improvement.

## Structured data

`lib/seo/jsonld.ts` continues to provide Organization, WebSite and BreadcrumbList utilities. Product/Offer structured data is not rendered because product information is available only after the browser calls the API.

## Verification

`npm test` covers metadata/sitemap helpers and catalog/cache behavior. Browser journeys run with the local API/Supabase test environment; no hosted deployment or search-engine indexing is asserted by unit tests. Haitian Creole metadata and customer-facing strings still need native-speaker review.
