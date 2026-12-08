# Next.js → Vite migration: pre-migration audit (2026-12-06)

Baseline: commit `b195ad6` on `main` ("use client-side"), Next.js 16.4.6 App Router on Cloudflare Workers through `@opennextjs/cloudflare`. The result of the migration is
in [report.md](report.md).

## 1. The `dev.anadepot.com/api/v1/categories` 503

| Observation (2026-12-06) | |
|---|---|
| Request | `GET https://dev.anadepot.com/api/v1/categories` (the browser called the **site's own origin**) |
| Response | `503` `{"status":503,"code":"api_not_configured"}`, header `x-opennext: 1` |
| Same request to the API origin | `GET https://ana-depot-api-671ab563217a.herokuapp.com/api/v1/categories` → `200`; with `Origin: https://dev.anadepot.com` the API answers `Access-Control-Allow-Origin: https://dev.anadepot.com` |

**Root cause.** The Worker serving `dev.anadepot.com` (`ana-depot-web-dev`) was an **older OpenNext build**. That build still contained the same-origin `/api/*` proxy
route, which needed a runtime `API_BASE_URL` binding. The binding was not set on the Worker, so the proxy answered "not configured". The code on `main` had already
removed the proxy and called the API directly (commit `b195ad6`), but that code had never been deployed to the dev Worker. The API and its CORS configuration were
working.

**Why the static build cannot repeat it.** The site's origin has nothing that answers an API path (`/api/**` is a static 404). Every API URL is built from
`VITE_API_BASE_URL`, and the build refuses to run when that value is missing, invalid or the site's own origin. `npm run check:architecture` fails CI if a relative
`/api` request, a proxy, a Worker script or a fallback origin comes back. Details: [deployment.md §7](../deployment.md#7-root-cause-of-the-devanadepotcomapiv1categories-503-and-why-it-cannot-recur).

## 2. What the Next.js app did on the server, and what replaces it

| Next.js / OpenNext feature in the baseline | Replacement in the static app |
|---|---|
| `src/proxy.ts`: bare URL → `/fr` or `/ht` (cookie, then `Accept-Language`) | `app/router/locale.ts#preferredLocale` in the browser (cookie, then `navigator.languages`, then `fr`); same cookie `ana_locale` |
| `proxy.ts`: Supabase session refresh on each request | The browser Supabase client refreshes its own session (`autoRefreshToken`) in the same cookies |
| `app/[locale]/auth/callback/route.ts`: code/token_hash exchange | `lib/auth/callback.ts` + `pages/auth/callback.tsx`: same exchange and the same error mapping, in the browser, once per load |
| Server admin gate (`admin/(app)/layout.tsx`, reads cookies) | `AdminGate` in `app/layouts/admin-layout.tsx`: client display state with the same decisions; the **API** is the authority for every staff call, as before |
| `generateMetadata` / static metadata, `robots.ts`, `sitemap.ts`, `manifest.ts` | Build-time prerendered heads, `robots.txt`, `sitemap.xml` (`vite/plugins.ts`, `vite/prerender-entry.ts`); runtime `<Seo>`; static `public/manifest.webmanifest` |
| `app/sw.js/route.ts` (service worker assembled per request) | `dist/sw.js` assembled at build time from the same `src/pwa/policy.js` + `sw.js` |
| `next.config.ts` headers (CSP, security, cache) | Generated `dist/_headers` (`lib/security/headers.ts`) |
| App Router file routes, `not-found.tsx`, `error.tsx` | `app/router/routes.tsx` (React Router data router, lazy routes), not-found and error elements; `_redirects` generated from it so unknown paths are real 404s |
| `next/link`, `next/navigation`, `next/image`, `next/font` | `i18n/link.tsx` (`Link`, intent prefetch), `i18n/navigation.ts`, `components/ui/smart-image.tsx` on a plain `<img>` (same sizes/loading), fonts self-hosted from the `@fontsource-variable/{geist,fraunces}` packages |
| `NEXT_PUBLIC_*` variables | `VITE_*`, read only in `core/config/env.ts` (validated, no fallback) |
| OpenNext Worker (`main`, R2 incremental cache, Durable Objects) | Assets-only Workers `ana-depot-web-spa(-dev)`: no script, no bindings |

No business logic ran on the Next.js server in the baseline: catalog, cart checks, reservations, payments and admin data were already browser → API calls through
`lib/api/http.ts`. Moving to a static app therefore changed the runtime around those calls and left the calls themselves unchanged.

## 3. Inventory carried over unchanged

- **Business rules** (backend-authoritative): reservation statuses and `allowedActions`, per-currency pricing (HTG/USD, never converted), stock, payments (cash; Stripe hosted
  Checkout when the store has configured it; MonCash/NatCash "coming soon" and disabled), pickup snapshots, idempotency keys, optimistic concurrency.
- **Auth**: Supabase UI blocks (source-copied forms), OAuth list from the project settings, cookie session (`@supabase/ssr`), no token in Web Storage.
- **Uploads**: presigned PUT URLs issued by the API (`lib/api/admin/upload.ts`); the browser never holds R2 credentials.
- **UI**: every component under `src/components` and `src/features`, Tailwind tokens (`styles/globals.css`), translations (fr/ht).
- **Endpoints**: none added, none removed. The endpoint functions in `lib/api/public.ts` and `lib/api/admin/*` are unchanged; only the shared resource hook (`lib/api/use-resource.ts`) now runs on TanStack Query.

## 4. Risks identified before the migration and how they were handled

| Risk | Handling |
|---|---|
| Crawlers without JavaScript see an empty shell | Build-time prerendered heads for public pages, including product and category pages when the public API is readable at build time |
| SPA fallback turns every unknown URL into a 200 | `_redirects` lists only real routes; unknown paths get the localized 404 shell with status 404 |
| Private pages cached by the host or the service worker | `Cache-Control: private, no-store` on every private prefix (with and without a locale); SW allow-list (tested) |
| CORS refusal once the browser calls the API directly | The browser already called the API directly on `main`; the API allows `https://dev.anadepot.com` (verified). The fix for CORS is the API's allow-list, never a proxy |
| Deploying over the running site | New Worker names (`-spa`); the OpenNext Workers stay untouched until a cutover is authorized |
| Next.js code coming back | `check:architecture` (dependencies, imports, directives, files) in CI |
