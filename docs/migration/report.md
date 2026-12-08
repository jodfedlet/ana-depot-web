# Next.js → Vite migration: final acceptance report (2026-12-08)

**Status: NOT ACCEPTED FOR PRODUCTION YET.** The SPA is verified end to end on a fully local stack (local Supabase Auth, the real Spring Boot API, PostgreSQL, MinIO
standing in for R2, the Cloudflare static-assets runtime through `wrangler dev`). What is still missing needs things this environment does not have:
- a Cloudflare preview deployment, which needs credentials and the owner's go-ahead;
- a hosted Supabase test project;
- R2 itself;
- a native Creole reviewer;
- a production API origin.

Those items are listed as **Unverified** with their exact prerequisites (§3). Nothing was deployed, committed or pushed. No DNS record, custom domain or production
data was touched.

Branch `migrate/vite-spa` (from `b195ad6`), uncommitted working tree. Audit, the 503 root cause and the Next.js → static mapping: [audit.md](audit.md).
Test environment: [e2e.md, "Fully local variant"](../e2e.md#fully-local-variant-no-hosted-project-supabase-cli--mailpit).

| | Count |
|---|---|
| **Verified** (§2) | **30** items (V1–V30) |
| **Unverified** (§3) | **9** items (U1–U9), each blocked by a named external prerequisite |
| **Failed** (§4) | **5** items (F1–F5): one caused by the migration (F5, offline product pages), two owner/contract decisions (F2, F3), one static-host limit (F1), one group of pre-existing suite drift (F4) |
| Defects found and fixed during this review (§5) | **8** (D1–D8), each with a regression test |

## 1. Architecture (unchanged since the migration)

```
Browser ── static files (HTML shell, prerendered heads, hashed assets, sw.js) ◀── Cloudflare Workers static assets (no script, no bindings, no routes)
   ├── HTTPS, absolute URL, CORS, Bearer token, X-Correlation-Id ──▶ Spring Boot API  (VITE_API_BASE_URL, build time)
   ├── Supabase Auth (identity only; session in first-party cookies) ──▶ Supabase project  (VITE_SUPABASE_URL)
   └── presigned PUT (URL issued by the API) ──▶ R2
```
Vite 8, React 19, React Router 8 (lazy routes under `/:locale`), TanStack Query 5 over the unchanged typed client `lib/api/http.ts`, `@supabase/ssr` cookie
sessions, build-time prerendered heads, a hand-written service worker. Workers `ana-depot-web-spa-dev` / `ana-depot-web-spa` are **new names** with no `routes`
or custom domain in `wrangler*.jsonc`. A deploy therefore cannot overwrite the OpenNext site or move `dev.anadepot.com`.

## 2. Verified

Environment for every item below unless stated otherwise:
- the local full stack (`docs/e2e.md`, fully local variant): Supabase CLI 2.67 with Mailpit, the API jar of `../ana-depot-api` at `8a7b577` (unmodified), PostgreSQL 17,
  MinIO;
- the production build served by `wrangler dev` (the Cloudflare static-assets engine) on `http://127.0.0.1:3100`, Chromium;
- test identities `@ana-depot.test` / `@example.test` only.

No production credential, account or customer data was used.

### 2.1 Code review (diff `b195ad6` → working tree: 299 files, +8 378 / −14 110)
| # | Item | Evidence |
|---|---|---|
| V1 | No Next.js runtime, config or import, no Server Components directive, no proxy, no Worker script, no relative `/api` call, no fallback API origin, no hard-coded environment URL | `check:architecture` OK on source and `dist`; `src/lib/architecture.test.ts` proves the guard **fails** on each violation (14 cases). Manual review: the only host names in `src` are source-attribution comments |
| V2 | No secrets in shipped files, **no source maps** | `check:bundle-secrets` (all of `dist`); a broader grep (`sb_secret_`, `service_role`, private keys, AWS key ids) finds only the validation code that *refuses* secret keys. Source maps: see §5 D7 |
| V3 | Dependencies | `npm audit`: 0 vulnerabilities (all and `--omit=dev`). Every runtime dependency is imported; `next`, `@opennextjs/*` removed |
| V4 | No business-logic or API-contract change | The commerce features (`features/{cart,reservations,payments,admin,…}`) differ from `b195ad6` only by the removed `"use client"` lines, `<Seo>` and `useSearchParams` from React Router. `lib/api/public.ts` and `lib/api/admin/*` are unchanged; the API repository is untouched (`git status` clean) |
| V5 | Obsolete Next config | Removed: `next.config.ts`, `open-next.config.ts`, `next-env.d.ts`, `src/proxy.ts`, the OpenNext scripts. Kept on purpose: `.gitignore` / ESLint ignore entries for `.next/` and `.open-next/` (a stale `.next/` folder still exists on this machine and must stay out of commits). One leftover comment ("In `next dev`…", `lib/api/http.ts`) and the CSP rationale (§6) were corrected |

### 2.2 Static checks
| # | Check | Result |
|---|---|---|
| V6 | `npm run lint` / `npm run typecheck` | 0 problems / 0 errors |
| V7 | `npm test` (Vitest) | **73 files, 655 tests passed** (631 at the migration; +24 regression and coverage tests, §5) |
| V8 | `npm run build` with the CI variables | OK; `check:architecture` OK; `check:bundle-secrets` OK |

### 2.3 Authentication and authorization (local Supabase Auth, real API)
| # | Item | Evidence |
|---|---|---|
| V9 | Customer registration with e-mail verification (Mailpit), sign-in, **session restoration after reload**, session in cookies only (no token in Web Storage), **expired access token refreshed** with rotation, **global revocation**, sign-out, password recovery in another browser, uniform answers that do not reveal whether an account exists | `npm run e2e:real` **59/59** |
| V10 | Expired/revoked session on a protected page → sign-in with `next`; anonymous `/admin` → sign-in; legacy auth URLs | `e2e:real`, `e2e:auth-flows` **44/45** (the one check needs the stub API, n/a here), `e2e:app-context` **34/34** |
| V11 | Social sign-in failure paths (no verifier, cancelled, provider error) end on `/auth/error?reason=oauth` with provider-neutral wording | `e2e:oauth` **21/21** (8 failed before fix D1) |
| V12 | **A customer cannot perform staff operations, even directly against Spring Boot**: 7 staff operations (list reservations, inventory, customers, pickup settings; create a category; request an image-upload ticket; register stock) answer **401** anonymous, **403** with a real customer token, **401** with a forged token; `/me.staff=false`; the UI shows "Accès refusé" with no admin navigation | `e2e/spa/full-stack.spec.ts` "authorization", screenshot [full-stack-4-customer-denied.png](evidence/full-stack-4-customer-denied.png) |
| V13 | Role-based UI and API for owner / manager / staff / customer / anonymous | acceptance `role-matrix` **47/48** (the failure is suite drift, §4 F4) |
| V14 | 401 → sign in again; 403 → fail closed | `e2e:real`, `role-matrix`, unit tests (`lib/api/errors`) |

### 2.4 Business workflows (seeded test store: 4 categories, 20 products, HTG and/or USD, sale prices, wholesale tiers, variants, several images, in-stock and sold-out products)
| # | Item | Evidence |
|---|---|---|
| V15 | Customer: browse → category → search → product page → cart → reservation → tracking. The server holds the stock (reserved +2, on hand unchanged); tracking in another browser needs the phone number | `full-stack.spec.ts` "customer"; [confirmation](evidence/full-stack-1-confirmation.png), [tracking](evidence/full-stack-2-tracking.png) |
| V16 | Staff: sign in → review → confirm → internal note (visible to staff, **absent** from the customer's view) → prepare → ready → cash payment → collect. On collection, on-hand and reserved stock each drop by 1, and the ledger reconciles | `full-stack.spec.ts` "staff"; [history](evidence/full-stack-3-staff-collected.png) |
| V17 | Rejection needs a reason, releases the stock (−3 reserved), and the customer sees "Refusée". Customer cancellation | `full-stack.spec.ts` "rejection"; acceptance `customer-cancellation` **17/17** |
| V18 | Backend rules hold whatever the UI offers: collect before payment → 409; payment before READY refused; overpayment → `overpayment_not_allowed`; wrong phone and unknown reference → identical 404; guest pending-reservation limit | `full-stack.spec.ts` (each outcome read back from the API) |
| V19 | Payment UI with **no real money**: pay-at-pickup wording, Stripe off by default, MonCash/NatCash receipt → review → confirm/reject → resubmission, a customer cannot confirm, counter staff cannot verify | acceptance `payment-messaging` **97/97**. Manual payments: **44/44**, run on a scratch copy of `e2e/storefront/manual-payments.mjs` whose only changes are the submit-button label and a distinct second receipt image (both are suite defects, §4 F4). The repository suite itself is not modified |

### 2.5 Object storage (MinIO standing in for R2: same presigned-URL protocol)
| # | Item | Evidence |
|---|---|---|
| V20 | Spring Boot is the only authority: `upload_type_not_allowed` (gif), `upload_too_large` (50 MB) refused at ticket time. The presigned URL is on the storage origin with `X-Amz-Signature`. The browser PUTs directly; `complete` verifies (fake bytes → `upload_signature_mismatch`, no upload → `upload_missing`). The image is public, listed, reordered, deleted (204), and the object is gone. Only staff may ask for a ticket (V12). **No storage credential in the browser** (V2) | `full-stack.spec.ts` "storage" |

### 2.6 Network, headers, static host
| # | Item | Evidence |
|---|---|---|
| V21 | Every API call goes directly to the configured API origin: 51 API + 4 Supabase requests over a public + staff journey, all 200, CORS `Access-Control-Allow-Origin` = the exact site origin, `X-Correlation-Id` on every request. **0 requests to the site's own `/api`**; `GET <site>/api/v1/categories` → **404** (no proxy). **0 CSP violations** | [local-full-stack-network.json](evidence/local-full-stack-network.json). Against the real **development API** (2026-12-06): [real-dev-network.json](evidence/real-dev-network.json) |
| V22 | Static host: every route 200 with the shell, deep links and reloads, unknown paths **404** (localized), `/api/**` 404, security and cache headers | `scripts/cf-smoke.mjs` **63/63**; Playwright `e2e/spa` desktop + mobile **41/41** |
| V23 | Accessibility | acceptance `accessibility` **136/136** (axe, 390/1280 px, fr/ht); Playwright axe on 13 pages × fr/ht |
| V24 | Admin at 390 px: no horizontal overflow | acceptance `admin-management` 14 × 390 px checks and `role-matrix` overflow checks now pass (were 16 failures, fix D4) |

### 2.7 PWA (loopback HTTP; Chromium treats it as a secure context)
| # | Item | Evidence |
|---|---|---|
| V25 | Manifest and icons, SW registration, offline page, cache isolation (no API response or private page cached), sign-out purge, update detection and cache invalidation | `e2e:pwa-update` **21/21** (silent update, old caches deleted). `e2e:pwa`: the repository suite stops at a stale selector (§4 F4). A scratch copy with only that selector corrected ran to the end: **52/56**. The 4 failures are F5 and false positives described in §4 |

### 2.8 SEO (crawler view, no JavaScript; [seo-audit-local.json](evidence/seo-audit-local.json))
| # | Item | Evidence |
|---|---|---|
| V26 | Each public page in fr and ht has: one `<title>`, a description, a canonical URL, `hreflang` fr/ht/x-default, Open Graph and Twitter tags, the right `lang`. Product pages: `og:type=product` and Product JSON-LD with **one Offer per currency** (e.g. 3 500.00 HTG and 28.00 USD, as the API states them, no conversion) plus BreadcrumbList. Home: Organization + WebSite. Categories: BreadcrumbList | build with `PRERENDER_CATALOG=required`: 68 prerendered pages (4 categories, 20 products) |
| V27 | `sitemap.xml`: 68 URLs (40 product, 8 category). `robots.txt` disallows every private section and `/api/` | same |
| V28 | **Private pages are `noindex`**: admin, account, auth, reserve, reservations, cart, search, payment and embed answer with `X-Robots-Tag: noindex, nofollow` (fix D5). Unknown pages: HTTP 404 with `noindex` | same; `src/lib/security/csp.test.ts` |
| V29 | No invented product information: titles, descriptions, prices and availability come from the API at build time. A missing price set produces no Offer | `lib/seo/pages.ts`, `jsonld.ts` and their tests |

### 2.9 Documentation
| # | Item |
|---|---|
| V30 | `README.md` §6 owner guide: the "copy the ID shown" step, which pointed to an account ID the denied page no longer shows, is replaced by the current procedure: check the e-mail shown on "Accès refusé"; in Supabase → Authentication → Users, set `app_metadata.roles` to `["admin"]`; sign out and back in; if still refused, look for `Synchronizing user … failed` in the API log. `docs/authentication.md`, `docs/e2e.md` (local full-stack configuration and hosted-project requirements), `docs/seo.md` and `docs/deployment.md` were updated to match the code |

## 3. Unverified: each needs an external prerequisite this environment does not have

| # | What | Exact prerequisite |
|---|---|---|
| U1 | **Isolated Cloudflare preview** of `ana-depot-web-spa-dev` (`https://ana-depot-web-spa-dev.<account-subdomain>.workers.dev`): HTTPS, assets and deep links on Cloudflare's edge, SW registration on a real HTTPS origin, edge headers, CSP/CORS from that origin. **No preview URL exists** | 1. `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit) + `CLOUDFLARE_ACCOUNT_ID`, or `wrangler login`. Not available here: `wrangler whoami` = not authenticated. Wrangler's `--temporary` throw-away account was **not** used, because it would publish outside the owner's account. 2. The owner's go-ahead to run `npm run cf:deploy:dev` (creates the new Worker only; no `routes`, the domain is untouched). 3. The preview origin added to the **API CORS allow-list** and to the **Supabase redirect allow-list** (no proxy by design, so without it the browser calls are refused). 4. A build with the development variables (`docs/deployment.md` §2). Then `node scripts/cf-smoke.mjs <preview> --api=<dev API>` and DevTools → Network |
| U2 | Hosted Supabase project: SMTP delivery, redirect URLs, key rotation, role edits in the dashboard, the role-sync webhook | A **dedicated hosted test project** (not the one with real customers): ref + publishable key, a confirmed staff identity with `app_metadata.roles=["admin"]`, the secret key **in the runner only**, a test inbox command; for the webhook, a staging API reachable from Supabase. Then `npm run e2e:preflight` and `npm run test:e2e:chromium:stack` (`docs/e2e.md`) |
| U3 | Real OAuth providers (consent screen, provider callback) | A provider enabled in that test project with a test account |
| U4 | **R2 itself**: bucket CORS for `PUT` from the site origin, the public https image domain, `og:image` (emitted only for https images) | An R2 test bucket + its server-side credentials **in the API's configuration** (never in the web build), the public domain in `VITE_ASSET_ORIGINS` |
| U5 | Production build and production configuration | A production API origin (`VITE_API_BASE_URL`, not defined yet) and the production Supabase project |
| U6 | **Native Haitian Creole review** (§7) | A native reviewer. **No native review was done**, and none is claimed |
| U7 | Online card payment (Stripe Checkout, refunds) | Stripe test-mode keys and webhook secret on the API; `npm run e2e:stripe-real`. Off by default |
| U8 | iOS/Safari and physical-phone PWA install and update | Devices |
| U9 | Performance on a real network and CDN | U1 |

## 4. Failed

| # | Check | Finding | Decision needed |
|---|---|---|---|
| F1 | `public-surface`: "a missing product is a real 404" | `/fr/products/<unknown>` answers **HTTP 200** with the shell; the app then shows the localized not-found view with `noindex` (a soft 404). A static host cannot ask the API whether a slug exists; the same was recorded at the baseline. Existing slugs are prerendered, and unknown non-product paths are real 404s | Accept the soft 404 (recommended), or rebuild on catalog change. A Worker that queries the API would bring back a server runtime, which the brief excludes. The test is unchanged |
| F2 | `public-surface`: "`GET /store/pickup`: no … contact data" | The API contract publishes the store's phone and e-mail (shown in the footer and on the pickup page) | Owner/API decision: is the store contact public? Then the suite expectation is outdated. Test and contract are both unchanged |
| F3 | `customer-journey`: pickup disabled → "no address is invented" | With pickup disabled, the form shows the unavailable notice and the owner's message **and** the store address, because the API still returns the location. UI code unchanged since `b195ad6` | Same as F2: should a disabled pickup hide the address? (API or UI change; not made) |
| F4 | Pre-existing suite drift: 41 of the 43 failures in `customer-journey`, `admin-management`, `role-matrix`, `manual-payments` | The suites expect things the app did not have **at `b195ad6` either**: the submit button "Envoyer la commande" (the app says "Passer la commande", unchanged dictionary); a ":9000" MinIO port (the stack uses 59000), so 0 images are found; both currency prices at once on the product page (the app has a header currency switch); the hero copy "Tout ce qu'il vous faut"; the role dialog wording "Commandes, paiements"; `availableQuantity` in public responses (the API returns `null` by design); a dashboard filter on `/admin?from=` (the app redirects `/admin` to `/admin/dashboard` without the query, as at the baseline); a 429 after 70 lookups (the stack raises the limit to 200); an identical second receipt (the API correctly refuses `receipt_duplicate`); in `e2e:pwa`, the offline "Commander" control is looked up as a link with `aria-disabled`, while the cart renders a disabled button (unchanged since `b195ad6`). That last lookup throws and aborts the suite. Most of the remaining failures are knock-on timeouts after the first wrong selector | Update the suites. Expectations were **not** changed here, following the API repository rule (never change established expectations to match an implementation). Equivalent journeys are verified in §2 |

| F5 | `e2e:pwa`: "offline: a product page visited before opens, with its name" | **Caused by the migration.** Offline, a product or category page opens with its saved frame and the offline strip, but without the product: the SPA reads it from the API, and the worker never caches API answers (that rule is unchanged from the baseline). Under Next.js the saved server HTML contained the product. The home page and the cart (with its saved lines) still work offline. Related suite checks fail for the same reason ("catalog JSON in the api cache", "caches hold entries … api 0"). A third check flags `/assets/vendor-supabase-*.js` and `/assets/reservations-*.js` as private URLs: these are public, hashed code files whose names contain those words (a false positive of the suite's URL pattern; no data is cached) | Owner decision: (a) accept "product pages need a connection", which is the current behaviour, now documented in `docs/pwa.md`; or (b) let the worker cache **public** catalog GETs (`/products/{slug}`, `/categories`) for offline reading. Option (b) changes a deliberate caching rule (stale prices are labelled offline, and the server re-prices at submission), so it was not done without that decision |

## 5. Defects found and fixed during this review (each with a regression test)

| # | Defect | Fix | Regression test |
|---|---|---|---|
| D1 | After a failed social sign-in, the **tab title** (read aloud by the route announcer) said "Ce lien ne fonctionne pas" (e-mail wording) | `pages/auth/error.tsx` | `pages/auth/error.test.tsx`; `e2e:oauth` 13/21 → 21/21 |
| D2 | The "signing out" mark was never cleared after a new sign-in, so later lost sessions were not redirected. Sign-out also navigated twice (gate + button race) | `lib/auth/auth-store.ts`, `features/account/account-gate.tsx` | `lib/auth/auth-store.test.ts`; `e2e:real` 58/59 → 59/59 |
| D3 | Six API error codes (`guest_pending_limit`, `guest_quantity_limit`, `mixed_currency`, `not_staff`, `owner_protected`, `role_forbidden`) had translations but were unknown to the client, so the generic message was shown | `lib/api/errors.ts` | `errors.test.ts`: every `apiErrors` key is a known code |
| D4 | Admin pages overflowed by 24 px at 390 px (long brand name; already true at the baseline) | `features/admin/admin-shell.tsx` (`truncate`) | the 16 existing 390 px checks of `admin-management` / `role-matrix` now pass |
| D5 | Private sections were `noindex` only after JavaScript ran: crawlers that don't run JS saw indexable shells | `X-Robots-Tag: noindex, nofollow` in the generated `_headers` (`lib/security/headers.ts`) | `lib/security/csp.test.ts` (every private path, with and without a language; no duplicate rules; ≤ 100 rules) |
| D6 | When TanStack Query cancelled a query (page change) after the headers had arrived, the cut-off body read was logged as `api.response.unexpected_format` at **error** level, i.e. a contract problem that did not exist | `lib/api/http.ts`: only a body that arrived and is not JSON is a format error. A cancelled read is silent; a dropped connection is a transient network error | `http.observability.test.ts` (3 tests); `e2e:real` console check |
| D7 | The build **published 91 source maps** (original source and comments); the Next.js app shipped none | `vite.config.ts` `sourcemap: false` | `check:architecture` fails on any `.map` in `dist` (`architecture.test.ts`) |
| D8 | The 404 and route-error pages carried hand-written Creole that existed nowhere in the dictionaries (new, unreviewed text) | They now use the existing `errorPage.*` entries | `app/router/route-error.test.ts` |

Test-harness fixes (no expectation changed):
- `manual-payments.mjs` opens the site before touching `localStorage`;
- `pwa/update.mjs` fetches `/sw.js` without the host's ETag;
- `full-stack.spec.ts` restocks its test product with a recorded RECEPTION movement;
- `auth-block.test.ts` skips `*.test.tsx` files when listing pages.

## 6. Security findings

- **Confirmed:**
  - No secrets, credentials or service-role key in the build or in `VITE_*`.
  - Tokens are only in Supabase's cookie storage.
  - No proxy: `/api` on the site is a 404.
  - CORS is an exact allow-list; the API answered 403 to a foreign origin on 2026-12-06.
  - The backend authorizes every staff operation independently of the UI (V12, V13).
  - Uploads go through API-issued presigned URLs only.
  - No source maps (D7).
  - `npm audit` is clean.
- **Recommendation (not changed):** the CSP keeps `script-src 'unsafe-inline'` from the Next.js app. The static build ships no inline executable script (only `src=` modules and JSON-LD data), so it can be removed. Verify on the preview (U1) before doing so. The rationale comment in `lib/security/csp.ts` is corrected.
- **Existing, recorded by `e2e:real`:** Supabase's own sign-up API reveals a confirmed account (`422 user_already_exists`) to anyone holding the public key. The app's UI does not; only a Supabase setting can close it.

## 7. Translation findings

- The `fr` and `ht` dictionaries are **identical in content** to `b195ad6`: 2 438 keys each, every value unchanged. Some files were split for lazy loading, and the change was checked by flattening and comparing both versions.
- Technical checks pass:
  - `ht` is typed against `fr`, so a missing key fails `tsc`;
  - placeholders are identical (tested).
- The only Creole the migration had added (the 404 and route-error texts) was replaced by existing dictionary entries (D8), so **no new Creole text** remains.
- **Needs a native reviewer** (U6). These are not changed and are not a native judgment; they are candidates seen while reviewing the strings the 404 pages now show:
  - `errorPage.notFoundText` "Lyen an ka gen tan **peze**…" may be meant as "pase" (expired);
  - spelling varies between "kòmann" and "kòmand", and between "le w" and "lè w" (`onlinePay.*`).

## 8. Performance (re-measured 2026-12-08)

Same script (`npm run perf:page-weight`), cold contexts, 2 runs per page, the build after all fixes, on the local full stack with a seeded catalog. Raw data and API
waterfall: [page-weight-vite-local-stack.json](evidence/page-weight-vite-local-stack.json). Earlier same-script runs: [Next baseline](evidence/page-weight-baseline-next.json),
[Vite on the dev API](evidence/page-weight-vite.json).

| Page | JS kB (Next → Vite 12-06 → now) | Requests now | Total kB now | FCP ms now | API requests | API waves |
|---|---|---|---|---|---|---|
| `/fr` | 296 → 286 → **279** | 42 | 431 | 76 | 11 | 2 (category rails need the category list) |
| `/fr/products` | 307 → 291 → **284** | 30 | 412 | 82 | 4 | 1 |
| `/fr/products/tapis-de-sol` (real product page) | – → – → **287** | 36 | 413 | 84 | 6 | 2 (category and related products need the product) |
| `/fr/auth/login` | 316 → 294 → **287** | 31 | 405 | 86 | – | – |
| `/fr/admin/dashboard` | 360 → 330 → **322** | 35 | 440 | 92 | – | – |

- **Verified:**
  - JS is about 7–8 kB smaller per page than on 2026-12-06 and 6–11 % smaller than Next.js, on the same script.
  - The API waterfall is at most **2 sequential waves**: the dependent requests start in parallel, and all of them finish ≤ 91 ms after navigation start (loopback).
- **Not comparable:**
  - Request count and total bytes against the 12-06 numbers: that catalog was empty, while this one has products and images.
  - Timings are loopback numbers.

No improvement is claimed beyond the byte counts. Real-network numbers need U1.

## 9. Regression run totals (2026-12-08)

| Suite | Result |
|---|---|
| Unit (Vitest) | 655/655 |
| Lint, typecheck, `check:architecture`, `check:bundle-secrets`, `npm audit` | pass |
| `cf-smoke` (static host, CI build) | 63/63 |
| Playwright `e2e/spa` desktop + mobile (CI build) | **41/41** |
| `full-stack.spec.ts` | 5/5 |
| `e2e:stub` / `e2e:admin-entry` / `e2e:oauth-list` / `e2e:unavailable` | 24/24 / 123/123 / 8/8 / 13/13 |
| `e2e:pwa` / `e2e:pwa-update` | repository suite aborted at a stale selector (22 passed, 2 failed); scratch copy with that one selector corrected 52/56 (F4, F5) / 21/21 |
| `e2e:real` / `e2e:auth-flows` / `e2e:app-context` / `e2e:oauth` | 59/59 / 44/45 / 34/34 / 21/21 |
| Chromium acceptance (`npm run test:e2e:chromium`, fresh stack) | **597 passed, 43 failed**: public-surface 182/184, customer-journey 50/68, customer-cancellation 17/17, admin-management 50/68, role-matrix 47/48, payment-messaging 97/97, manual-payments 18/22, accessibility 136/136. All 43 failures are F1–F4. On the first run (before the fixes): 595 passed, 69 failed |

## 10. Deployment and rollback (unchanged)

[docs/deployment.md](../deployment.md):
1. Deploy the **new** Worker `ana-depot-web-spa-dev`. Its config has no route or domain, so the OpenNext site keeps serving `dev.anadepot.com`. Verify on `workers.dev` (U1).
2. With the owner's authorization only, move the domain.
3. Rollback: Cloudflare version rollback (seconds); move the domain back to the untouched OpenNext Worker (minutes); `git revert`.

The OpenNext Workers, their R2 cache buckets and Durable Objects stay until production acceptance.
