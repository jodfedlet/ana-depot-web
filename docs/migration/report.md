# Next.js → Vite migration: final acceptance report (2026-12-08, phase 3 final run)

**Status: NOT ACCEPTED FOR PRODUCTION.**
- On the fully local stack, every suite runs and **every check passes** (§0.0, §0.1). The two failures of the phase-3 run (P3-F1 hold period, P3-F2 SKU) were API defects from the 2026-11-29 WIP commit; the owner decided both on 2026-12-08 and both are fixed (§0.0).
- Several things this environment cannot reach remain **unverified** (§0.4): the Cloudflare preview, a hosted Supabase project, R2, production configuration, a native Creole reviewer, and Stripe.
- Production readiness is **not** claimed.

Nothing was deployed, committed, pushed or merged. No DNS record, custom domain or production data was touched.

The local stack:
- local Supabase Auth (CLI) and Mailpit;
- the real Spring Boot API jar;
- PostgreSQL;
- MinIO standing in for R2;
- the Cloudflare static-assets runtime through `wrangler dev`.

Web branch `migrate/vite-spa`: the migration and most of phase 3 were committed by the owner as `e69e713` (2026-12-08 11:44 −05:00). The last suite reconciliations (§0.5: admin F/G, storefront 7/11/14/15, `routing.spec.ts`), `features/admin/common.test.tsx`, the owner-decision changes (§0.0) and this report are **uncommitted**, as are the API decision changes (V29, hold default, tests, docs). API `main`: the phase-3 changes (pickup privacy, the image-test fix) were committed by the owner as `2e82c75` (same time) on top of `8a7b577`, the unchanged HEAD used for the P3-F2 check. No commit was made by the agent. Audit, the 503 root cause and the Next.js → static mapping: [audit.md](audit.md).
Test environment: [e2e.md, "Fully local variant"](../e2e.md#fully-local-variant-no-hosted-project-supabase-cli--mailpit). §1–§10 are the first acceptance review (kept as the record). Where phase 3 changed a result, §0 is current.

## 0. Phase 3 final run (2026-12-08)

### 0.0 Owner decisions of 2026-12-08 (P3-F1, P3-F2): implemented and verified

**D6, hold period: 3 days (not 5).** Root cause (P3-F1): `StoreDefaults.apply` filled the store's own `holdPeriodDays` with `HOLD_DAYS = 5`, so the admin read never said "none set" and every read-modify-write save stored 5; `application.yaml` also defaulted to 5. Fix (API): the store's own number stays `null` when unset (read and save); the default comes from `ana.reservation.default-hold-days` (`ANA_RESERVATION_HOLD_DAYS`, default **3**) and is applied by `StoreHoldPolicy` and reported as `effectiveHoldPeriodDays`; the default customer texts name the effective number. An explicit store number still wins and can be cleared back to the default.
- The two test assertions `7ddd6d3` had rewritten to 5 (`PickupSettingsApiIntegrationTest`, `ReservationExpiryIntegrationTest`) are back to the approved 3. New: `PickupHoldPeriodApiIntegrationTest` (unset → 3; a save keeps it unset, nothing stored; explicit 7, 5, then cleared → 3), `ReservationHoldDefaultTest` (binder and `application.yaml` default 3), `StoreDefaultsTest` (texts, singular, invalid default), web `features/admin/store-settings.test.tsx` (overview: default 3 / own 7) and `pickup-form.test.ts` (an unset number stays unset in the request).
- Copy change: the default customer texts used to say "cinq jours" / "senk jou"; they now give the number ("conservée 3 jours", "pandan 3 jou"). **The Creole wording needs the native review (U6).**
- Data caveat (owner): a database that ran the WIP build may already hold `holdPeriodDays: 5` saved by an admin form without anyone choosing it. Check `store_settings` (key `pickup`) and the `PICKUP_SETTINGS_CHANGED` audit entries before production; clear it in the admin if 5 was not chosen. Nothing was changed automatically.

**D22, SKU: mandatory.** Root cause (P3-F2): `7ddd6d3` removed the domain check `sku_required`, `V27` dropped the database constraint, a test asserted publishing without a SKU, and the form said "optional, even to publish", while `docs/domain.md` and the protected `CatalogConstraintsIntegrationTest.anActiveProductMustHaveASku` still required it. Restored rule (the V1 rule): a product needs a SKU unless it is a DRAFT.
- Domain: `Product.requirePublishable` → 422 `sku_required` (create as ACTIVE, publish, edit of a published product). Database: `V29__product_sku_required_again.sql`, check `products_sku_required_unless_draft` (also refuses a blank SKU); `products_sku_key` (unique) unchanged. Frontend: the publish checklist names "Référence (SKU)", the field is no longer labelled optional. The protected test is **unchanged** and passes.
- Tests: the WIP block of `AdminProductApiIntegrationTest` now asserts the rule (draft without SKU allowed; activation 422 and it stays DRAFT; after adding a SKU, 200; ACTIVE create without SKU 422); new `ProductSkuRequiredIntegrationTest` (5: domain and database, ACTIVE/INACTIVE/blank/draft); `FlywayMigrationIntegrationTest` covers V29; web `product-form.test.ts`; acceptance admin D (form blocks publishing and names the reference, a draft saves, the API refuses activation, the draft is removed again).
- **Data, no invention:** V29 first counts published products with a null or blank SKU. If any exists it **stops with their ids and changes nothing** (no SKU generated, none overwritten); give each its real SKU or move it back to DRAFT, then deploy again. Proven on a throwaway database (V1–V28, offending rows → V29 refused, rows unchanged; after the fix V29 applied, then null/blank on ACTIVE refused, draft accepted, duplicate refused by `products_sku_key`). The local e2e data: 20 ACTIVE products, all with a SKU, no case-insensitive duplicate. Hosted and production databases were **not** inspected (no access). Read-only pre-deploy check to run on each database first:

```sql
-- 1. published products V29 would refuse (must return 0 rows)
select id, status, sku from products where status <> 'DRAFT' and (sku is null or btrim(sku) = '');
-- 2. SKUs that differ only by case or surrounding spaces (products_sku_key is exact; report to the owner, do not change)
select lower(btrim(sku)) as normalized, count(*), array_agg(id) from products where sku is not null group by 1 having count(*) > 1;
```

- Note for review: the form intro still says the reference is required "pour enregistrer"; under the rule a DRAFT may be saved without one. The wording was not changed (pre-existing, stricter than the rule).

**Verification on the stack** ([decisions-local.json](evidence/decisions-local.json), `e2e/artifacts/review/decisions-verify.mjs`, after the full acceptance run): **19/19**. API unset → `null`/3; PostgreSQL stores no number; public policy text says 3 days (fr, ht); admin overview says "durée par défaut de 3 jours"; field empty; a UI save leaves it unset; a newly ready reservation is held exactly 3 days; explicit 6 through the UI is stored and shown, clearing returns to 3; SKU: API ACTIVE create 422, draft 201, publish 422 and stays DRAFT, editing page blocks publishing and names the reference, field not labelled optional; PostgreSQL refuses null and blank SKU on ACTIVE with `products_sku_required_unless_draft`, constraint text as migrated, V29 applied.

### 0.1 Passed (executed in this run, fresh stack, the builds below)

**After the owner decisions (2026-12-08, current):** API full Maven suite **779 tests, 0 failures, 0 errors**, 7 skipped (rebuilt jar contains V29). Chromium acceptance on a fresh stack: **816 passed, 0 failed, 0 skipped, 0 blocked, 8/8 suites — ACCEPTED** (public-surface 186, customer-journey 145, customer-cancellation 17, admin-management 143/143, role-matrix 48, payment-messaging 97, manual-payments 44, accessibility 136). Decisions verification **19/19** (§0.0). `check:all`: lint, typecheck, **677/677** unit tests (+3: overview default/own hold, unset hold kept unset). Gate: CI build, `check:architecture`, `check:bundle-secrets` pass; cf-smoke 63/63; SPA **45/45**; stub 24/24; admin-entry 123/123; oauth-list 8/8; unavailable 13/13; pwa-update 21/21; e2e:pwa 68/68. The real-Supabase suites (`e2e:real`, `auth-flows`, `app-context`, `oauth`, `full-stack`) were not rerun after the decisions: the change touches neither authentication nor their pages; their results below are from the phase-3 run. Two runs were needed to get there, each failure traced (P3-D8, P3-D9 in §0.5).

The table below is the phase-3 run before the decisions (kept as the record).

| Suite | Result | Notes |
|---|---|---|
| API: full Maven suite (`./mvnw test`, Testcontainers PostgreSQL + MinIO) | **767 of 768 passed**, 7 skipped, 1 failed (P3-F2) | includes the new pickup tests: `StorePickupPublicContactTest` 4/4, `PickupSettingsApiIntegrationTest` 8/8, `PickupPublicContactOptInApiIntegrationTest` 1/1 |
| Chromium acceptance (`npm run test:e2e:chromium`, fresh stack, rebuilt API jar) | **811 passed, 1 failed** (P3-F1), 0 skipped, 0 blocked; 8/8 suites ran | public-surface 186/186, customer-journey 145/145, customer-cancellation 17/17, admin-management 138/139, role-matrix 48/48, payment-messaging 97/97, manual-payments 44/44, accessibility 136/136. Earlier runs of this phase: 525/26 (accept-4), 652/5, 809/3 (each failure investigated: §0.5) |
| Unit (Vitest), lint, typecheck (`npm run check:all`) | **674/674**, pass | +2 `features/admin/common.test.tsx` (per-currency figures) |
| `check:architecture` (CI build and full-stack build), `check:bundle-secrets`, `npm audit --omit=dev` | pass, pass, 0 vulnerabilities | new rule `csp-script-src` |
| `cf-smoke` (CI build on the static host) | 63/63 | |
| Playwright `e2e/spa`, desktop + mobile (CI build) | **45/45** | includes F1 unknown product and F2/F3 pickup privacy (`pickup-privacy.spec.ts`) |
| `e2e:stub` / `e2e:admin-entry` / `e2e:oauth-list` / `e2e:unavailable` | 24/24 / 123/123 / 8/8 / 13/13 | |
| `e2e:pwa` (PWA build v1, full stack) / `e2e:pwa-update` | **68/68** / 21/21 | F5 offline catalog checks, §0.2 |
| `e2e:real` / `e2e:auth-flows` / `e2e:app-context` / `e2e:oauth` | 59/59 / **45/45** / 34/34 / 21/21 | auth-flows ran as designed, against its stub API on :8086. The earlier 44/45 came from the real API holding that port: its one check reads the stub's `/__calls` |
| `full-stack.spec.ts` | 5/5 | |
| **Production CSP in Chromium** ([csp-browser-local.json](evidence/csp-browser-local.json)) | pass | §0.2 |

### 0.2 What the evidence shows for the phase-3 items

**Pickup privacy (F2, F3), on the API and in the browser**
- On a fresh stack with the default configuration, `GET /api/v1/store/pickup` returns a location with **no `phone` or `email` key at all**. Keys present: storeName, addressLine, city, region, country, postalCode, additionalLocationInfo, schedule, closureInfo.
- The API tests check the raw body: no `"phone"`, no `"email"`, and no stored number.
- With `ANA_PICKUP_PUBLIC_CONTACT=true` (`ana.pickup.public-contact`), the contact is published while pickup is available. A disabled pickup still publishes no location and no instructions (`PickupPublicContactOptInApiIntegrationTest`). The binder defaults to `false` (`StorePickupPublicContactTest`).
- In the browser:
  - `pickup-privacy.spec.ts`: disabled → only the owner's message; no address, phone, e-mail or instructions, even if an older API still sends them. Available without contact → address shown, no `tel:` link.
  - `customer-journey`, on the real API: "the owner's message is shown, no address is invented".
- Staff screens (reservation snapshot, settings) still show the contact; they are authenticated.

**Offline catalog (F5): `e2e:pwa` 68/68 plus `src/pwa/policy.test.ts`**
- Only public catalog reads (products, product search, product by slug, categories) enter the `api` cache. No pickup, reservation, `me`, admin, auth or Supabase answer, and no request carrying `Authorization`, is stored.
- Each saved answer carries the time it was received (`x-ana-cached-at`).
- Offline, a visited product or category page opens from the saved copy. Its availability is labelled "not checked (saved data)", never as current stock, and the page claims no pickup place and no online payment.
- An answer older than **24 hours** (aged in the test to 25 h) is **not** shown. The boundaries are unit-tested: up to 60 s of clock skew is stale-but-usable, beyond it the answer has expired.
- Back online, the answer is re-read and replaced, and current availability returns.
- Sign-out (also seen from another tab) empties the `pages` and `api` caches.
- Reservation, tracking, account, sign-in and admin show the 503 offline notice. A reservation POST fails, with no queue and no fake success.
- Limits per cache kind: api 120 entries, images 80.

**CSP (`'unsafe-inline'` removed from `script-src`)**
- On the production build served by the static-assets runtime, 11 documents were visited (public pages in fr/ht, an unknown product, sign-in, and staff admin pages after a real sign-in). All carried one CSP whose `script-src` is `'self'` only (no `unsafe-inline`, no `unsafe-eval`), and the journey raised **0** violations.
- A positive control injected an inline script and an inline `onerror` handler. Both were **blocked** (`inlineScriptRan: false`, `inlineHandlerRan: false`, 2 violation events), so the policy is enforced, not merely present.
- Console errors on that run: the 2 blocked control items, plus the expected 404 for the unknown product.
- `check:architecture` refuses any `_headers` `script-src` other than `'self'`, any inline executable `<script>` (JSON-LD excepted) and any inline `on*=` handler.
- Not changed: `style-src` keeps `'unsafe-inline'` (inline style attributes from the UI library; outside this task).

**Unknown products (F1, accepted limitation)**
- The localized not-found view appears with `noindex`, no canonical link, no JSON-LD, no product `og:*` and no description. The slug is not in the sitemap.
- Checked by `public-surface` on the real stack and by `routing.spec.ts`.
- The HTTP status stays **200** (soft 404): a static host cannot ask the API whether a slug exists ([seo.md](../seo.md)).

### 0.3 Failed in the phase-3 run (both fixed after the owner decisions, §0.0; kept as the record)

| # | Check | Root cause | Needed |
|---|---|---|---|
| P3-F1 | `admin-management` H: "settings overview reflects the server … the approved default applies when the store set none" | **API defect, pre-existing** (since `7ddd6d3`, 2026-11-29, WIP commit). `StoreSettingsServiceImpl` reads pickup settings through `StoreDefaults.apply`, which fills `holdPeriodDays` with `HOLD_DAYS = 5` when the store set none. So the admin read never reports "none set" and the overview always shows the "set" wording. Any read-modify-write save (the admin form, or a suite's `{...current, ...patch}`) then **persists 5 as the store's own number**: the audit trail shows `holdPeriodDays null → 5` at the first save. This contradicts the documented admin contract (`PickupDtos`: `holdPeriodDays` null = none set, `effectiveHoldPeriodDays` separate). Also, D6 is **APPROVED at 3 days** (API `docs/decisions.md`, API `CLAUDE.md`), but the code applies **5**: `StoreDefaults.HOLD_DAYS = 5` and the `ANA_RESERVATION_HOLD_DAYS:5` default in `application.yaml`. So a store that set no number holds ready orders 5 days, not the approved 3 | API fix plus owner confirmation: keep `holdPeriodDays` null in the admin read (and in what a save writes back) while still applying the default, and bring the default back to the approved 3 days, unless the owner now wants 5. The test was not changed |
| P3-F2 | API `CatalogConstraintsIntegrationTest.anActiveProductMustHaveASku` | **Pre-existing: fails on unchanged HEAD `8a7b577`**, run in a separate clean copy (14 run, 1 failed, the same assertion). `7ddd6d3` (2026-11-29) removed the domain `sku_required` check and added `V27__product_sku_optional.sql`, which drops the database constraint, while `docs/domain.md` still says "SKU (required unless DRAFT)". The admin form now says "Référence (SKU, facultatif)" | Owner decision: is the SKU optional? Then the protected test and `docs/domain.md` change, with approval. If it is required, a new migration restores the constraint. Not changed here (AGENTS.md: protected regression test) |

### 0.4 Unverified (need an external prerequisite; not claimed)

U1–U9 in §3 are all still open. In short:
- the Cloudflare preview (no credentials, no go-ahead);
- a hosted Supabase test project (SMTP, redirect URLs, webhook);
- real OAuth providers;
- **R2** (MinIO is not R2: bucket CORS, public domain, `og:image`);
- production build and configuration (no production API origin yet);
- a **native Creole review**, which now also covers the phase-3 strings `pwa.availabilityUnchecked` and the `ht` MANAGER role help ("Kòmand, peman, …");
- Stripe;
- iOS/physical devices;
- real-network performance.

Also unverified: the CSP and the service worker on a real HTTPS edge origin (U1). Here they ran on loopback HTTP, which Chromium treats as secure.

### 0.5 Defects and test reconciliation in this phase

**Defects fixed (each with a regression test)**

| # | Defect | Fix | Test |
|---|---|---|---|
| P3-D1 | The public pickup answer still had `"phone": null` / `"email": null` keys (privacy by omission was incomplete). `jsonPath(...).doesNotExist()` passes for `null`, so the API test could not see it | API `PublicLocationDto` (`@JsonInclude(NON_NULL)` for the contact) | raw-body assertions in `PickupSettingsApiIntegrationTest`, `StorePickupPublicContactTest` (JSON has no contact keys); `public-surface` |
| P3-D2 | The MANAGER role help omitted payments, which the API grants (`PAYMENTS_*`) | `fr`/`ht` `admin-team.ts` | `role-matrix` 48/48 |
| P3-D3 | The new CSP blocked the accessibility suites' `addScriptTag` (inline axe) | `page.evaluate(AXE)` in `e2e/spa/a11y.spec.ts`, `e2e/audit/a11y-public.mjs`, `e2e/a11y/run.mjs` | accessibility 136/136 |
| P3-D4 | Suites named `run.mjs` (storefront, admin, PWA) overwrote each other's result file | `E2E_SUITE_ID` from `run-all.mjs` | runner report |
| P3-D5 | `E2E_INBOX_COMMAND` with arguments failed (`execFile` ENOENT) | split into program and arguments (`lib.mjs`) | customer-journey e-mail checks |
| P3-D6 | **`e2e/admin/run.mjs` never called `process.exit`**, also at HEAD: after a clean finish it recorded no result file and exited 0 even with failures, so CI could not see them (it was only recorded when it crashed) | the same ending as the storefront suite | runner report (admin-management now recorded: 138/139) |
| P3-D7 | API test `AdminProductImageApiIntegrationTest.completionRecordsAnAuditEntryAndAnOutboxEvent…` failed in every full run (passed alone) | Root cause **measured** in a full run with a temporary diagnostic (removed): the test profile disables the background dispatcher, so earlier classes leave events PENDING in the shared database. **880** were ahead of this product's event, and one `dispatchOnce()` delivers one batch (50 here), so the event was still PENDING when asserted. A targeted 3-class ordering repro passed, consistent with a backlog smaller than one batch. Fix (test only): dispatch, bounded to 500 cycles, until this product's event has gone through. The assertions are unchanged (exactly one event, its type, payload and no storage path, plus the audit entry) | the full suite: passes (767/768, the remaining failure is P3-F2) |
| P3-D8 | Acceptance run 7 (with the decisions): admin D "the product list searches on the server (by SKU)" found **2** products | Test data, not the product rule: the new "Sans référence" draft is created in this run's category, and the search also matches the category name. The draft is now deleted at the end of its block (checked: 204, then 404). The search check is unchanged | run 8: admin-management 143/143 |
| P3-D9 | Gate: SPA "an unknown product … not-found view" failed on `/ht` (desktop and mobile) with a network error | The `/ht` visit is the second navigation: the service worker then controls the page and fetches public catalog reads itself (24 h policy), and a **page** route does not see a worker's requests, so the worker reached the unresolvable CI origin. The stub is now a **context** route (answers the preflight itself), so the 404 also goes through the worker as it would in production. Assertions unchanged | gate 45/45; the test repeated 5× per project: 10/10 |

**Changed suite expectations (F4)**

Every change is marked `F4` in the suite. None weakens a business assertion: where a literal changed, the business outcome is asserted directly.

| Suite / check | Was | Now | Evidence it was an intended change |
|---|---|---|---|
| storefront, many | submit "Envoyer la commande" | "Passer la commande" | dictionary unchanged since `b195ad6` |
| storefront 1 (hero) | literal "Tout ce qu'il vous faut" | hero is category-neutral (no category or specialist trade named) | `a0b6106` redesign, `3375fa0` vocabulary |
| storefront 4 / admin (prices) | both currency prices on the product page | one price at a time via the **header** currency switch; both checked by switching | `327b2d5` (2026-11-29) |
| storefront 4/6, admin (stock) | public `availableQuantity` | public availability word only ("Disponible", "Peu de stock", "Épuisé"); quantities via the staff API | `be01961`, `docs/api.md` |
| storefront 5–9, admin F | one order with HTG and USD lines | one currency per order; a mixed cart is blocked (`Choisissez une seule devise`, API 422 `mixed_currency`); the journeys run in HTG | `be01961`/`327b2d5`, `docs/product-rules.md` |
| storefront 7 | confirmation title "Commande reçue" | "Commande enregistrée" (the rest of the truthfulness check unchanged) | `3375fa0` changed the title and, by mistake, the matcher to a third wording (its message: E2E matchers "NOT re-run") |
| storefront 11 | error title "Commande non envoyée" | "Commande non enregistrée" | same commit, same mistake |
| storefront 11 | "the cart check flags the line and blocks sending" | sending again is **refused again by the server** with the translated message, and still nothing is reserved | `327b2d5`/`be01961`: no public counts; `lib/cart.ts checkLine` flags only out-of-stock lines ("the server rejects an oversell") |
| storefront 14 | button "Enregistrer" | "Enregistrer les modifications" | `6568313` added the currency-preference form ("Enregistrer la préférence") to the profile page |
| storefront 15 (390 px) | add the tee in USD | add it in HTG (the default; the header switch is in the menu at 390 px; the cart only feeds the overflow checks) | one currency per order |
| storefront 17 | 429 after 70 lookups | within `E2E_LOOKUP_LIMIT` (the stack's configured limit) | `e2e/stack/up.sh` |
| admin F | button "Accepter" | "Confirmer" | `3375fa0` ("accept" → "confirm"; it updated the dialog matcher only) |
| admin F | terms version `env.TERMS` | the version the API publishes (`/store/policies`) | `2ca5054` (2026-12-01) removed `env.TERMS`; the check compared with `undefined` |
| admin G | collected HTG **and** USD for the journey's guest | collected HTG shown under HTG, USD shows "—", no combined figure. The two-currency rendering moved to `features/admin/common.test.tsx` | one currency per order, and every guest order is its own customer record (`ReservationServiceImpl.customerOf`), so a guest can no longer hold two currencies |
| admin | `/admin?from=` | `/admin/dashboard?from=` | `872499d` |
| admin, storefront images | `:9000` MinIO | `E2E_ASSET_BASE_URL` | stack port |
| admin images | `image/png` | `image/jpeg` + JPEG SOI | `be01961` `ImageIoSanitizer` (metadata-free JPEG). Cosmetic finding: the object key still ends in `.png` |
| manual-payments | identical second receipt image | a distinct image per upload (the API refuses `receipt_duplicate`, correct) | API rule |
| `e2e:pwa` | "Commander" as a link with `aria-disabled`; private-URL regex flagged hashed code files | the disabled button; hashed assets excluded | cart markup unchanged since `b195ad6` |
| `routing.spec.ts` (new) | n/a | the stub answers the preflight through `stubBackend` | the first run failed only for `/ht`, on a preflight the test's own stub answered with a 404 |

### 0.6 Deployment prerequisites (unchanged order; nothing done)

1. ~~Owner decisions P3-F1 and P3-F2~~: decided 2026-12-08 (3 days; SKU mandatory) and implemented (§0.0). Before deploying the API: run the read-only SKU check of §0.0 on each database, and check the stored pickup hold number (D6 data caveat).
2. Commit the two working trees (web branch `migrate/vite-spa`, API `main`), with review.
3. U1: Cloudflare credentials and the go-ahead for `npm run cf:deploy:dev`. That creates a new Worker only, with no route or domain. The preview origin also goes on the API CORS allow-list and the Supabase redirect allow-list. Then `cf-smoke` and the CSP/SW checks on HTTPS.
4. U2/U4/U5: a hosted Supabase test project, an R2 test bucket (`VITE_ASSET_ORIGINS`), and a production API origin.
5. The decision on `ANA_PICKUP_PUBLIC_CONTACT` for production (default `false`: phone and e-mail are not public).
6. U6: a native Creole review.
7. Only then, with the owner's authorization: moving the domain (§10).

### 0.7 Incident 2026-12-08: dev.anadepot.com sign-in ("Redirection…", then "Page introuvable" from `sw.js`)

**Root cause: the host, not the application.** `dev.anadepot.com` is served by a **Render static site** (every response carries Render's `rndr-id` header, behind the Cloudflare proxy), deployed 2026-12-08 18:01 UTC outside this repository (no Render configuration exists in it). `docs/deployment.md` puts dev on the Cloudflare Worker `ana-depot-web-spa-dev`. Render does not read Cloudflare's `dist/_redirects` and `dist/_headers`: it serves them as public files (`GET /_redirects` → 200 `binary/octet-stream`) and applies neither. So:
- only prerendered pages exist there (`/fr`, `/fr/products`, info pages); **every other app route is a real 404** with the plain `dist/404.html` ("Page introuvable · Nou pa jwenn paj sa a", 693 bytes): `/fr|ht/auth/login` (with or without `?next=`), **`/fr|ht/auth/callback`**, `/fr/admin`, `/fr/account`, cart, product pages…;
- **no security headers at all**: no CSP, no `frame-ancestors`/anti-framing, no `no-store` on private pages (cf-smoke: "no CSP", "frameable", "private page is cacheable").

**Why the 404 "came from `sw.js`".** After a first visit the worker controls the site; a private navigation (`/auth/**`, `/admin/**`) is classified `private-page` and answered by `fetch(request)` straight from the network, never from a cache (`src/pwa/policy.js`, `sw.js#privatePage`). It passes the host's 404 through unchanged, so DevTools shows `sw.js` as the initiator. With the worker blocked (scenario L) the answer is the same 404. The worker does not create, rewrite or cache it, and it never sees cross-origin navigations (Supabase, Google).

**The two screenshots.** Reached from inside the app (`/fr` → footer → `/admin` → gate → login, all client-side) the sign-in page renders and the Google button works: `supabase.co/auth/v1/authorize` (provider=google, PKCE S256, `redirect_to=https://dev.anadepot.com/fr/auth/callback?next=%2Fadmin`) → 302 `accounts.google.com`. "Redirection…" is the state while the browser leaves for Google. Any load of the login URL itself (direct, refresh, or **back from Google**, which reloads it in Chromium, Firefox and WebKit; no back/forward-cache restore was observed) is the host's 404: screenshot 2. Completing Google would return to `/fr/auth/callback?code=…`, also a 404 there, so **sign-in can never complete on that host**.

**Not contributing (checked):**
- Service worker: navigation classes, SPA fallback (the worker has none: routing is the host's), query strings (passed through), unknown routes (real 404 kept), OAuth (cross-origin, bypassed), stale shells (private pages are never cached or served from cache). On a correct host, 27/27 below.
- React Router: `auth/login|sign-up|forgot-password|update-password|error` and `auth/callback` are registered under `/:locale`; `*` is last; the callback shows a loading state, never not-found; the admin gate sends signed-out visitors to `/auth/login?next=/admin`.
- Supabase (public endpoints only): Google and e-mail enabled; `/authorize` → Google with the right `redirect_uri` (`…supabase.co/auth/v1/callback`) and `redirect_to`. PKCE (`@supabase/ssr` cookie verifier, `detectSessionInUrl: false`, single `exchangeCodeForSession` in `lib/auth/callback.ts`). The hosted **redirect allow-list could not be read** (dashboard access): see below.
- `next`: the official `safeNextPath` (same origin only; `//`, `https://`, `/\`, `javascript:` → `/account`), applied when starting OAuth and again in the callback.

**Changes (no application behaviour changed):**
- `scripts/cf-smoke.mjs`: new check "the host applies the generated routing and header rules" (`/_redirects` and `/_headers` must not be served; names Render when `rndr-id` is present). dev: FAIL with that diagnosis (49 of 65 checks fail there); local Cloudflare runtime: 65/65.
- `e2e/real-supabase/oauth-callback-routing.mjs` (`npm run e2e:oauth-callback`), 27 checks, service worker in control, real local Supabase PKCE codes, real API: login fr/ht with and without `next` (direct and refresh: 200 shell through the worker), callback without code → `/auth/error`, `/fr/admin` signed out → login `next=/admin`, unknown pages stay real 404s, in-app navigation; callback with a real code and `next=/admin` → `/fr|ht/admin/dashboard` (`/api/v1/me` 200), refresh right after, the code used once and removed from the address bar; existing session; expired session with the refresh token revoked → sign-in with `next=/admin`; unsafe/missing `next` through the real callback → `/fr/account`. **Negative control:** the same suite against a plain static server that ignores `_redirects` like Render (`e2e/artifacts/review/plain-static-host.mjs`) reproduces dev exactly (`404 sw=true`, "Page introuvable", callback 404 with the code left in the URL): 24 of 27 fail; the 3 that pass do not depend on the host.

**Regression run after the change (local stack, Cloudflare runtime):** `check:all` (lint, typecheck, 677/677 unit), gate: CI build, `check:architecture`, `check:bundle-secrets`, cf-smoke **65/65**, SPA 45/45, stub 24/24, admin-entry 123/123, oauth-list 8/8, unavailable 13/13, pwa-update 21/21, e2e:pwa 68/68; authentication: **e2e:oauth-callback 27/27**, e2e:real 59/59, e2e:oauth 21/21, e2e:app-context 34/34, full-stack 5/5, e2e:auth-flows 45/45 (with its stub API).

**Evidence:** [dev-auth-repro.json](evidence/dev-auth-repro.json) (Chromium on dev.anadepot.com, read-only, no sign-in; Supabase `code`/`state` redacted, Google URLs cut to origin+path). The Google consent screen and a Google account round trip were **not** executed (no test Google account; production identities not used).

**Required to fix dev (external, needs the owner's authorization; nothing was deployed or changed):**
1. Serve dev from the documented host: `npm run cf:deploy:dev` (Worker `ana-depot-web-spa-dev`, build variables of `docs/deployment.md`), then move `dev.anadepot.com` from the Render origin to that Worker (Cloudflare → Worker → Domains & Routes; the DNS record currently proxies to Render). Then `node scripts/cf-smoke.mjs https://dev.anadepot.com --api=<dev API origin>` must be 65/65.
   Keeping Render instead would need its own rewrite and header rules re-created by hand in Render (a rule per app route; Render cannot give unknown `/fr/**` the localized 404 shell). Not recommended.
2. Supabase (hosted project) → Authentication → URL configuration: allow `https://dev.anadepot.com/fr/auth/callback` and `https://dev.anadepot.com/ht/auth/callback` (or `https://dev.anadepot.com/**`), Site URL as documented. Not verifiable here.
3. Google Cloud OAuth client: authorized redirect URI `https://fkffuvmedrqpttqtrxgt.supabase.co/auth/v1/callback` (observed in use; Google accepted the request up to its sign-in page).
4. After the move: a real Google sign-in on dev with a test account, ending on `/fr/admin` (staff) or `/fr/account`.

Visitors whose worker is installed need nothing: it never cached these pages and will pass the new host's 200 through.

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

## 4. Failed (first review; current status in §0.3)

F1 is an accepted limitation (§0.2); F2/F3 and F5 were implemented in phase 3 (§0.2); F4 was reconciled (§0.5).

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
- **Done in phase 3:** `script-src` is `'self'` only, verified in Chromium on the production build with an enforcement control (§0.2). Still to verify on the HTTPS preview (U1).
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

## 9. Regression run totals (first review; superseded by §0.1)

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
