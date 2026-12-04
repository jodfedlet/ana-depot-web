# Cloudflare Pages deployment

The web app is deployed as a **static Next.js export**. Cloudflare Pages serves the files in `out/`; it runs no Next.js server, no Worker adapter, no Pages Function and no request-time application code, so serving the storefront costs no Workers CPU. Authentication and business API calls run in the visitor's browser and connect directly to Supabase and the configured Spring Boot API.

## Configure Pages

Connect the repository under **Workers & Pages → Create → Pages → Connect to Git**:

| Setting | Value |
|---|---|
| Framework preset | None (do **not** pick the "Next.js" preset: it adds a server adapter) |
| Root directory | `/` (the `ana-depot-web` repository root) |
| Production branch | `main` |
| Build command | `npm run build` |
| Build output directory | `out` |
| Node.js | 24 (`.node-version`) |

`npm run build` is `next build` (with `output: "export"`) followed by `scripts/finalize-pages-export.mjs`, which writes `_headers`, `_redirects` and the localized `404.html` files into `out/`. There is no `wrangler.jsonc`, `functions/` directory or `_worker.js`; do not add one. A project that was previously deployed as a Worker needs a **new Pages project**: the Worker, its routes and its bindings (`API_BASE_URL`, …) are not used any more.

## Build variables

Set these in Pages **Settings → Environment variables**, for Production and Preview separately. Values are compiled into the static output: changing one requires a new build.

| Variable | Required | Notes |
|---|---:|---|
| `NEXT_PUBLIC_API_BASE_URL` | Yes | Spring Boot API origin only (no path, query, fragment or credentials). The build fails without it. An HTTPS storefront requires HTTPS here. |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase Auth project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public key only. The build refuses a secret/service-role key. |
| `NEXT_PUBLIC_SITE_URL` | Production | Public storefront origin: canonical URLs, hreflang, Open Graph, sitemap, robots. When set, **the build reads the public catalog from the API** for the sitemap and fails if it cannot. |
| `SITEMAP_ALLOW_PARTIAL` | No | `true` builds even when the catalog cannot be read (sitemap without products and categories). |
| `NEXT_PUBLIC_ASSET_ORIGINS` | If serving remote images | Comma-separated public image origins (R2/CDN) for the CSP and the service worker. Without it the CSP allows `https:` images and the service worker's image fetches are refused by `connect-src`. |
| `NEXT_PUBLIC_UPLOAD_ORIGINS` | If uploads are used | Comma-separated **exact** origins of the storage upload endpoint (R2: `https://<account-id>.r2.cloudflarestorage.com`), added to CSP `connect-src` only. No wildcard, no path (the build fails). Without it the browser blocks product image uploads, receipt uploads and receipt previews. The R2 CORS rule on the private buckets must allow the storefront origin. |
| `NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS` | No | Provider allow-list and order; empty means every provider enabled in Supabase. |
| `NEXT_PUBLIC_API_DEBUG` | No | Browser diagnostic logging; unset/false in production. |
| `PWA_VERSION` | No | Service-worker cache version; a new value per build by default. |
| `SECURITY_HTTPS_ONLY` | No | `true` adds HSTS and `upgrade-insecure-requests`. Only once the custom domain is HTTPS-only. |
| `SECURITY_CSP_REPORT_ONLY` | No | Observe-only CSP. |
| `EMBED_ALLOWED_ORIGINS` | No | Comma-separated exact origins allowed to frame the embed pages. |
| `NEXT_PUBLIC_CHECKOUT_TEST_ORIGIN` | Never in a deployment | Local fake-Stripe test only. |

Never give the frontend build a Supabase service-role key, database, storage, Stripe or API secret.

## Routing

There is no single-page-app catch-all (`/* /index.html 200`): every route is a real HTML file, and `_redirects` covers only what cannot be one.

| Request | Answer |
|---|---|
| A static route (`/fr/cart`, `/ht/admin/products/new`, …) | its exported HTML |
| A route with a run-time parameter: `products/*`, `categories/*`, `reservations/*`, `reserve/confirmation/*`, `admin/{products,categories,customers,manual-payments,reservations}/*` | one exported **shell** per route, rewritten (200) for the HTML and for the router's `.txt` payloads, so direct visits, refreshes and client-side navigation all work. The browser reads the parameter from the URL. |
| A URL without a language (`/`, `/products?q=…`) | the root page, which redirects in the browser: `ana_locale` cookie, then browser languages, then `fr`; path and query kept |
| Removed authentication URLs (`/login`, `/fr/register`, `/admin/sign-in`, …) | HTTP 307 to the current page |
| `/{fr,ht}/auth/callback` | static page that completes the PKCE or token-hash exchange in the browser |
| Anything else | HTTP 404 with the localized not-found page (`out/{fr,ht}/404.html`) |

The list of dynamic routes lives once, in `src/lib/routing/static-export-paths.ts`; a unit test compares it with `src/app`. **Adding a `[param]` page requires adding it there.** The finalizer enforces Pages' limits (100 header rules; 2000 exact and 100 pattern redirects) and writes exact rules first, as Pages requires.

## Headers

`_headers` is generated from the build-time security policy (`src/lib/security/`): the CSP, `X-Frame-Options: DENY` and the other security headers on everything; embed pages replace the CSP (`frame-ancestors`) and drop `X-Frame-Options`; account, admin, auth, reservation and payment paths are `private, no-store`; hashed assets are immutable; `/sw.js` is revalidated.

## API CORS (Spring Boot, `ana-depot-api`)

The browser now calls the API directly, so the API must allow the storefront's exact origin(s):

```
ANA_CORS_ALLOWED_ORIGINS=https://www.example.com
```

Comma-separated exact origins, no wildcard; empty means no browser origin is allowed. Add a Pages preview origin only if previews must reach that API. The API already allows the methods and the headers the app sends (`Authorization`, `Content-Type`, `Accept`, `Idempotency-Key`, `X-Correlation-Id`) and exposes `X-Correlation-Id` and `Retry-After`; credentials (cookies) are not used cross-origin. The API must be publicly reachable by visitors' browsers.

Two consequences of calling the API directly, to check on the API side:

- Rate limits are now keyed on each visitor's address instead of the web server's. If the API runs behind a proxy, confirm it trusts the right client-IP header.
- Product-image and receipt uploads go straight to private storage with a presigned URL, and receipts are read back through short-lived links: the private buckets' CORS rules must allow the exact storefront origin, and `NEXT_PUBLIC_UPLOAD_ORIGINS` must name the storage endpoint origin.

## Supabase

Set **Site URL** to the storefront origin and add **Redirect URLs** `https://<origin>/fr/auth/callback` and `https://<origin>/ht/auth/callback`. Provider secrets stay in the Supabase dashboard.

## Local production preview

```bash
npm ci
npm run build
npm run start        # serves out/ with `wrangler pages dev` on loopback
```

`npm run dev` remains the development server (it supplies the headers and redirects itself). Validate routing and headers with the Pages preview: `npm run e2e:static` (see the header of `e2e/static/run.mjs`).

## Rebuilding after catalog changes

The storefront shows catalog changes at once (the browser asks the API). Only `sitemap.xml` waits for a build: create a **deploy hook** (*Settings → Build → Add deploy hook*) and call it after catalog work or daily. See `docs/seo.md`.

## Verifying a build before and after deployment

```bash
# the output, against the values it is meant for (fails on any local or plain-http value)
EXPECT_API=https://<api> EXPECT_SITE=https://<site> EXPECT_SUPABASE=https://<ref>.supabase.co EXPECT_ASSETS=https://<images> EXPECT_UPLOAD=https://<account-id>.r2.cloudflarestorage.com npm run verify:deployment
# plus the real API and Supabase (read only): readiness, CORS, anonymous refusal, image origins, sign-in settings
EXPECT_API=… EXPECT_SITE=… EXPECT_SUPABASE=… EXPECT_ASSETS=… EXPECT_UPLOAD=… EXPECT_UPLOAD_BUCKETS=<uploads>,<receipts> SUPABASE_KEY=<publishable key> npm run verify:deployment -- --live
# the deployed (or previewed) site: nested routes, redirects, 404, headers, caching
EXPECT_API=https://<api> npm run verify:deployment -- --site https://<deployment>
```

Never upload an `out/` directory built on a developer machine with `.env.local`: let Pages build from its own variables.

## After the first deployment (not verified locally)

The Pages emulator is not the hosted service. On the real project, check: a direct visit and a refresh of a product, a reservation and an admin detail page; client-side navigation from the catalog to a product (no full reload); `/login` and `/` redirects; `curl -I` headers on `/fr`, `/fr/embed/catalog` and `/fr/account`; a 404 URL; sign-in, e-mail confirmation and OAuth callback; API CORS; the service worker update after a second deployment.
