# Deployment — static site on Cloudflare (Workers static assets)

The web app (storefront + administration) is a **static single-page application**. `npm run build` writes everything to `dist/`; a static host serves those files and
nothing else. There is no server code, no request-time rendering, no `/api` route and no proxy: the browser calls the Spring Boot API directly at the origin fixed at
build time (`VITE_API_BASE_URL`), and Supabase directly for identity.

Status (2026-12-09): **built and verified locally on the same static-assets runtime Cloudflare uses (workerd through `wrangler dev`), including against the real
development API. Not deployed**: deploying and moving a domain need the owner's authorization (see "Cutover"). Evidence: [migration/report.md](migration/report.md).

**Current state of `dev.anadepot.com` (observed 2026-12-09, read-only):** the `anadepot.com` zone is on Cloudflare DNS (`adam`/`paislee.ns.cloudflare.com`), and
`dev.anadepot.com` is a **proxied** record (`server: cloudflare`, target hidden by the proxy) whose origin is **Render** (every answer carries `rndr-id`). It is not a
Cloudflare Worker. Render serves the files of `dist/` but ignores `_redirects` and `_headers`: only prerendered public pages answer, while `/fr|ht/auth/*`, `/account`,
`/admin`, `/cart` are 404, no CSP is sent, and `_redirects`/`_headers` are downloadable (`npm run smoke:hosted -- https://dev.anadepot.com …`: 16/65 checks pass).
That is the cause of the 2026-12-09 authentication incident ([incidents/2026-12-09-auth-admin-access.md](incidents/2026-12-09-auth-admin-access.md)).

**Intended architecture:** `dev.anadepot.com` → Worker **`ana-depot-web-spa-dev`** (Workers static assets, `wrangler.dev.jsonc`). Production → Worker `ana-depot-web-spa`
(`wrangler.jsonc`) once a production API exists.

## 0. Three origins

Each origin is a different site for the browser, CORS, CSP and Supabase. Configure them separately and never with a wildcard.

| | Preview (isolated) | Development (permanent) | Production |
|---|---|---|---|
| Origin | `https://ana-depot-web-spa-dev.<workers-subdomain>.workers.dev`, the exact URL `wrangler deploy` prints. `<workers-subdomain>` is the account's workers.dev subdomain (Workers & Pages → Overview) | `https://dev.anadepot.com` | **not defined yet** (domain and API to be decided) |
| Served by | Worker `ana-depot-web-spa-dev` on its workers.dev route | today Render (proxied DNS record); after the cutover the same Worker `ana-depot-web-spa-dev` | Worker `ana-depot-web-spa` |
| Build | the development build (section 2): `VITE_SITE_URL=https://dev.anadepot.com`, so the preview serves the SAME files the cutover will serve. Canonical/sitemap URLs name the development domain, and the auth callbacks are relative, so they stay on the preview | development build | production build (never the dev API) |
| API CORS (`ANA_CORS_ALLOWED_ORIGINS` of the dev API on Heroku) | **added temporarily** (the SPA calls Spring Boot directly from the browser, so without it every API call fails) | permanent | the production API's own list |
| Supabase Redirect URLs (dev project `fkffuvmedrqpttqtrxgt`) | **added temporarily**: `<preview>/fr/auth/callback`, `<preview>/ht/auth/callback` | permanent: `https://dev.anadepot.com/fr/auth/callback`, `…/ht/auth/callback`; Site URL `https://dev.anadepot.com` | the production project's |
| Google OAuth client "Authorized redirect URIs" | **unchanged**: Google only ever redirects to the Supabase OAuth callback `https://fkffuvmedrqpttqtrxgt.supabase.co/auth/v1/callback`, never to a site | unchanged | the production Supabase project's callback |
| R2 bucket CORS (presigned `PUT`) | add temporarily only if image upload is tested on the preview | permanent | production bucket |
| Lifetime | until the development cutover is accepted (section 5, step 6); then remove every temporary entry above | permanent | permanent |

## 1. What is deployed

| Path in `dist/` | What it is | Cache policy (from `_headers`) |
|---|---|---|
| `index.html` | the application shell (generic head) | `no-cache` (revalidated on every load) |
| `fr.html`, `fr/products.html`, `fr/info/*.html`, `ht/...` | **prerendered** public pages: same shell, but with the page's real `<title>`, description, canonical, hreflang, Open Graph/Twitter and JSON-LD, for crawlers and link previews that do not run JavaScript. Product and category pages too when the public API was reachable at build time (`PRERENDER_CATALOG`) | `no-cache` |
| `fr/404.html`, `ht/404.html` | the localized not-found shell (`noindex`), served with status **404** for unknown pages under a language | `no-cache` |
| `404.html` | a plain bilingual 404 page that does not load the app: every path outside the app, `/api/**` first | |
| `assets/*` | content-hashed JS/CSS/fonts | `public, max-age=31536000, immutable` |
| `sw.js` | the service worker (version per build) | `no-cache` + `Service-Worker-Allowed: /` |
| `_redirects` | which paths get the shell (generated from the route table) | |
| `_headers` | CSP, security and cache headers (generated from the build variables) | |
| `robots.txt`, `sitemap.xml`, `manifest.webmanifest`, icons, `offline.*` | | |

Routing rules (`_redirects`, generated by `vite/plugins.ts` from `src/app/router/routes.tsx`):
1. every prerendered page answers itself;
2. every route of the app under `/fr` and `/ht` (`/fr/products/:slug`, `/fr/admin/customers/:key`, …) and the bare legacy paths (`/products`, `/login`, …, which the app
   redirects to a language) get the shell with status 200;
3. anything else is a **real 404**: `fr/404.html` / `ht/404.html` under a language (the app shows its localized not-found view), the plain `404.html` elsewhere. In
   particular `https://<site>/api/v1/...` is a 404 HTML page: the API lives on its own origin.

Headers (`_headers`, generated by `src/lib/security/headers.ts`): CSP with `connect-src 'self' <Supabase> <VITE_API_BASE_URL> <asset origins>`, `frame-ancestors 'none'`
(embed pages: `'self'` + `EMBED_ALLOWED_ORIGINS`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS when `SECURITY_HTTPS_ONLY=true`,
`Cache-Control: private, no-store` for every personal section (`admin`, `account`, `auth`, `reservations`, `payment`, with and without a language), and
`X-Robots-Tag: noindex, nofollow` for every section crawlers must not index (those plus `reserve`, `cart`, `search`, `embed`; the list is `PRIVATE_PATHS` in `src/lib/seo/head.ts`).

## 2. Build variables

All configuration is **build time** (it is inlined; change = rebuild + deploy). `VITE_*` values are public. Full list: [`.env.example`](../.env.example).

| Variable | Development (`dev.anadepot.com`) | Production |
|---|---|---|
| `VITE_API_BASE_URL` | `https://ana-depot-api-671ab563217a.herokuapp.com` | **not defined yet** (never the dev API) |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` | the development project's URL and **publishable** key | the production project's |
| `VITE_SITE_URL` | `https://dev.anadepot.com` | the production origin |
| `VITE_ASSET_ORIGINS` | the public R2/CDN image origin | same |
| `SECURITY_HTTPS_ONLY` | `true` | `true` |
| `PRERENDER_CATALOG` | `auto` | `auto` (or `required` to fail the build when the catalog cannot be read) |

The build **refuses** to run with a missing/invalid API origin (not an origin, `http://` in production, the site's own origin) or with a Supabase secret/service-role key.
It never needs a Supabase secret, database URL, R2 credential or Stripe secret.

Matching settings outside this repository name the **exact** origin. The values for each origin are in section 0:
- API: `ANA_CORS_ALLOWED_ORIGINS`, for direct browser requests. Checked for dev: `https://dev.anadepot.com` is allowed and `http://127.0.0.1` is refused.
- Supabase: *Site URL* and *Redirect URLs* `https://<origin>/fr/auth/callback` and `https://<origin>/ht/auth/callback`.
- Google OAuth client: only the Supabase callback `https://<project>.supabase.co/auth/v1/callback`.
- R2 bucket CORS: `PUT` from the site origin (presigned uploads).

## 3. Cloudflare setup

The static site is deployed to **new Workers** that only serve assets — `ana-depot-web-spa-dev` (`wrangler.dev.jsonc`) and `ana-depot-web-spa` (`wrangler.jsonc`) —
next to the previous OpenNext Workers (`ana-depot-web-dev`, `ana-depot-web`), which are left untouched. Reasons: a deploy can never overwrite the running site, the old
Workers' Durable Objects and R2 cache are not touched (removing those classes would need a destructive migration), and rollback is moving a domain back.

With Workers Builds (Git integration), one project per Worker:

| Setting | Value |
|---|---|
| Worker name | `ana-depot-web-spa-dev` (must equal `name` in `wrangler.dev.jsonc`) / `ana-depot-web-spa` |
| Build command | `npm ci && npm run build` |
| Deploy command | `npm run cf:deploy:dev` / `npm run cf:deploy:prod` |
| Root directory | `/` |
| Build variables | section 2 (**Settings → Build → Variables**); there are no runtime variables, secrets or bindings |

Or from a machine: `npm ci && <variables> npm run build && npm run cf:deploy:dev`.

## 4. Verify before cutover (isolated preview)

A new Worker answers on its `*.workers.dev` URL only, and deploying it changes nothing on `dev.anadepot.com`. The full procedure, with every command and the pass
conditions, is the runbook [incidents/2026-12-09-preview-and-identity-runbook.md](incidents/2026-12-09-preview-and-identity-runbook.md). In short:

1. Local gates: `npm run check:all && npm run build && npm run check:architecture && npm run check:bundle-secrets`.
2. Deploy the development build to the preview: `npm run cf:deploy:dev`.
3. Add the preview origin to the dev API's `ANA_CORS_ALLOWED_ORIGINS` and to the dev Supabase Redirect URLs (section 0). This is **required**: the SPA calls Spring Boot
   directly from the browser, there is no proxy, and the preview is a different origin. (Before 2026-12-09 this document said the preview must not be added. That rule
   is withdrawn: without the entry, nothing that needs the API or a sign-in can be accepted on the preview.)
4. `npm run smoke:hosted -- <preview> --api=https://ana-depot-api-671ab563217a.herokuapp.com`: 65/65 checks. This covers every route returning 200 with the shell,
   unknown pages returning real 404s, `/api/*` returning 404, headers (CSP `connect-src` names the API), `no-store` on private sections, and immutable hashed assets.
5. Real sign-ins (Google staff and customer, e-mail staff), staff identity, hosted API authorization, service worker: runbook sections 4–6.

## 5. Cutover of `dev.anadepot.com` from Render to `ana-depot-web-spa-dev` (needs the owner's authorization)

Moving the custom domain changes DNS records: **do not do it without explicit authorization**, and only after every preview check of section 4 passed.

1. **Record the current state for rollback.** In Cloudflare → `anadepot.com` → DNS → Records, write down the `dev` record exactly: type, target (the Render
   host), proxy status and TTL. Leave the Render service and its custom-domain setting untouched.
2. Cloudflare → DNS → delete that `dev` record. A Worker custom domain cannot be attached to a hostname that already has a DNS record. From here until step 3,
   `dev.anadepot.com` does not resolve, so do steps 2 and 3 back to back.
3. Workers & Pages → `ana-depot-web-spa-dev` → Settings → Domains & Routes → Add → Custom domain → `dev.anadepot.com`. Cloudflare creates the record and the certificate.
4. Immediately run `npm run smoke:hosted -- https://dev.anadepot.com --api=https://ana-depot-api-671ab563217a.herokuapp.com`. It must pass 65/65, and the response must
   no longer carry `rndr-id`. Then run the Google staff and customer checks of the runbook against `https://dev.anadepot.com`.
5. Open tabs of the old site keep the Render shell until the next navigation. The new `sw.js` then takes over (`docs/pwa.md`).
6. After acceptance, remove the temporary preview entries:
   - the preview origin from `ANA_CORS_ALLOWED_ORIGINS`;
   - the two preview callback URLs from the Supabase Redirect URLs;
   - the preview origin from the R2 bucket CORS, if it was added.

   Optionally disable the workers.dev route of the Worker (Settings → Domains & Routes).
   The scheduled `hosted-smoke.yml` workflow already targets `https://dev.anadepot.com`. It fails until this cutover is done, and passes once it is.

Production: the same steps for `ana-depot-web-spa` once a production domain and production API exist and the development cutover has been accepted. The production
domain and its DNS record are not defined yet; this document does not assume them.

## 6. Rollback

| Situation | Action | Time |
|---|---|---|
| A static release on the Worker is bad | Workers & Pages → `ana-depot-web-spa-dev` → Deployments → roll back to the previous version (each version is complete and self-contained), or `npx wrangler rollback --config wrangler.dev.jsonc` | seconds |
| The Worker preview is bad (before any cutover) | nothing to roll back on `dev.anadepot.com`. Fix and redeploy, or delete the preview deployment. Remove the temporary CORS/Supabase entries if the preview is abandoned | — |
| The cutover is bad | Workers & Pages → `ana-depot-web-spa-dev` → Domains & Routes → remove `dev.anadepot.com`, then DNS → recreate the record recorded in section 5 step 1 (same type, Render target, proxy status). Render was never changed, so it serves again as before. Run `npm run smoke:hosted` to confirm `rndr-id` is back | minutes |
| Back to the Next.js source | `git revert` the migration merge (the old app is in history: `git log --diff-filter=D -- next.config.ts`) | |

Keep the Render service and the older OpenNext Workers (`ana-depot-web(-dev)`, with their R2 cache buckets and Durable Objects) until the static site has been
accepted in production. Only then delete them, as a separately authorized step.

## 7. Root cause of the `dev.anadepot.com/api/v1/categories` 503 (and why it cannot recur)

(Historical: on 2026-12-06 the domain was served by the OpenNext Worker. By 2026-12-09 it was served by Render, which causes a different failure: see the status at the top.)

Observed before the migration (2026-12-06): `GET https://dev.anadepot.com/api/v1/categories` → **503** `{"status":503,"code":"api_not_configured"}` with header
`x-opennext: 1`. The deployed development Worker was an **older OpenNext build** that still contained a same-origin `/api/*` proxy route and expected a runtime
`API_BASE_URL` binding that was not set; the browser called the site's own origin, and the Worker answered "not configured". The current code base had already removed the
proxy, but that deployment was never replaced.

After the migration there is nothing on the site's origin that can answer an API path: `/api/**` is a static 404 (verified: `e2e/spa/routing.spec.ts`,
`scripts/cf-smoke.mjs`), every API request goes to `VITE_API_BASE_URL` (verified in the browser, `e2e/spa/*`), the build refuses a missing or same-origin API URL,
and `npm run check:architecture` fails CI if a relative `/api` request, a proxy, a Worker script or a fallback origin comes back.

## 8. Operating notes

- **Caching:** hashed assets never go stale; HTML and `sw.js` revalidate on every load; there is no server-side page or data cache (catalog data is read live by the browser).
- **Service worker:** never caches API responses or private sections (`src/pwa/policy.js`, tested). Updates are silent and never interrupt unsaved work (`docs/pwa.md`).
- **Observability:** every API request carries `X-Correlation-Id` and is visible in DevTools → Network under the API origin (`docs/observability.md`). The static host
  has nothing to log beyond Cloudflare's request analytics (`observability.enabled` in the Wrangler configs).
- **SEO:** see `docs/seo.md` (prerendered heads, runtime `<Seo>`, sitemap, robots, JSON-LD, noindex on private pages).
