# Ana Dépôt — quality engineering: assessment, journey inventory, gaps and plan

Audit of both repositories on 2026-12-08 (web `migrate/vite-spa`, API `fix/hold-default-and-sku-required`). Numbers are counted from the code and from executed runs, not estimated.
The application is a **Vite + React static SPA** (no Next.js since the migration) calling the **Spring Boot API** directly; Supabase Auth; PostgreSQL (Flyway);
R2 for images and receipts (MinIO in tests). Cells below name the test that covers a scenario, or say **GAP**. A cell is only filled when the test was read.

## 1. Current testing architecture (assessment)

| Layer | Tooling in place | Size | Runs in CI? | Assessment |
|---|---|---|---|---|
| API unit (domain, pure services) | JUnit 5 | 204 test methods in non-`*IntegrationTest` classes (domain, pure services, config) | yes (`API CI`, `mvn test`) | Good: money, pricing, reservation state machine, staff roles, retry policy |
| API integration | JUnit 5 + Spring Boot test + **Testcontainers PostgreSQL 17** (one shared container), MinIO container, GreenMail (SMTP), MockMvc with the **real security chain**, locally signed JWTs | 543 test methods in 69 `*IntegrationTest` classes (779 tests executed with parameterized cases, 7 opt-in skipped) | yes | Strong: lifecycle, concurrency (20 buyers / 5 units, opposite-order locks, racing payments), idempotency, constraints, access matrix (every endpoint × role), migrations from empty DB, provider independence, audit/outbox. Real PostgreSQL only (no H2) |
| API external dependencies | Stripe: fake **port** (`CheckoutGateway`) + real webhook signature check; SMTP: GreenMail; R2: MinIO (+ opt-in real R2, `R2_TEST_ENABLED`) | | yes (R2 real: no) | The real Stripe HTTP adapter has no HTTP-level test (GAP-7) |
| Web unit / component | Vitest (node + jsdom), Testing Library | 677 tests, 76 files | yes (`Web CI`) | Good on pure logic (money, forms, policy, auth helpers); thin on rendered screens (few component tests) |
| Static host / build | `check:architecture`, `check:bundle-secrets`, `npm audit`, `cf-smoke` (65 checks incl. `_redirects`/`_headers` applied) | | yes (CI build) | Good |
| Browser, stubbed backend | `@playwright/test` (`e2e/spa`, 45 tests, Chromium desktop+mobile), stub-Supabase suites | ~210 checks | SPA: yes; stub suites: **no** | Good |
| Browser acceptance, real stack | Custom Node runners on `playwright-core` (`e2e/storefront`, `e2e/admin`, `e2e/a11y`; `e2e/run-all.mjs`), axe-core | **816 checks, 8 suites** (last run 816/0) | **no** (GAP-1) | Broad and verifies persisted state through the API; but Chromium only, ~475 fixed waits (`sleep`/`settle`), no traces, sequential, single shared seed |
| Auth with real GoTrue | `e2e/real-supabase/*` (real, auth-flows, oauth, app-context, oauth-callback) | 186 checks | **no** (GAP-1) | Good |
| PWA | `e2e/pwa` (68 + 21) | | no | Good |
| Performance | `CatalogSearchPerformanceTest` (opt-in), `QueryCountIntegrationTest`, `perf:concurrency`, `perf:page-weight` | | no | No load baseline (GAP-4) |
| Security | headers/CORS/HSTS/rate-limit/access-matrix integration tests, public-surface XSS/SQLi inputs, bundle secret scan, npm audit | | partly | No DAST scan (GAP-5) |
| Cross-browser / visual | — | | — | Chromium only; no screenshot assertions (GAP-2, GAP-3) |
| Contract web ↔ API | hand-written DTOs in `src/lib/api/*` vs `docs/api.md`; springdoc OpenAPI is served by the API | | — | Drift is caught only by the full-stack suites (GAP-6) |

**Execution reality before this change:** only the fast layers ran in CI. The real-stack browser suites, the auth suites and the PWA suites ran on a developer machine through
scripts outside the repository. The web app had no deployment workflow, so nothing stopped a broken deployment: on 2026-12-08 `dev.anadepot.com` was served by a host that
ignores `_redirects` and sign-in was impossible (`docs/migration/report.md` §0.7). The API's dev deployment is gated by its own tests only.

**Reliability notes.** API: the shared PostgreSQL container makes classes share data; tests use unique data and deltas (convention in API `CLAUDE.md`), and one order-dependent
failure was found and fixed this phase (outbox backlog, P3-D7). Browser acceptance: stable in the last runs (816/0), but its fixed waits make it timing-dependent and slow;
it is the main maintenance risk. No test was found that asserts something false or is vacuous; `docs/e2e.md` "Scenario coverage" was stale (said "blocked" for suites that now run,
and "48 hours" for the 3-day hold) and is superseded by this document.

## 2. Business journey inventory and coverage matrix

Legend: **A** = API integration test (class), **U** = unit test, **B** = browser acceptance (suite / section), **S** = stubbed browser test. Columns: Happy path, Validation,
Authorization, Network failure, Persistence failure (constraint / rollback), Concurrency, Retry / idempotency, DB state verified, UI state verified.

| Journey | Happy | Validation | AuthZ | Network | Persistence | Concurrency | Retry/idem | DB state | UI state |
|---|---|---|---|---|---|---|---|---|---|
| Storefront navigation, discovery (fr/ht, 390/1280) | B public-surface 1–2, order-journey 1 | — | — | B public-surface 10 | n/a | n/a | n/a | A PublicCatalogApi | B |
| Search, filter, sort | A CatalogFullTextSearch (21), B order-journey 1 | U SearchQuery | — | B public-surface 10 | n/a | n/a | n/a | A | B (admin D list) |
| Product detail, availability | A PublicCatalogApi, B order-journey 1/3 | — | — | S routing (unknown product) | n/a | n/a | n/a | A | B |
| HTG / USD pricing, retail/sale/wholesale | U ProductPricing, Money; A ReservationFlow (snapshots, per-currency) | A ReservationFlow (price not servable) | — | — | A ReservationConstraints | — | — | A | B order-journey 8, admin D |
| Cart | U cart logic, B order-journey 2 | B order-journey 3 | n/a | B public-surface 10 | n/a | U (HTG+USD sum capped at stock) | n/a | n/a (browser state) | B |
| Reservation submission | A GuestReservationApi, B order-journey 4 | A GuestReservationApi, ReservationFlow (duplicate lines) | A (guest vs account) | B order-journey 6 (network error + retry) | A failedReservationLeavesStockUntouched | A twentyCustomersCompeteForFiveUnits, B order-journey 7 | A Idempotency, Concurrency (one key, concurrent) | A | B |
| Accept / reject / cancel / prepare | A AdminReservationApi, B admin F | A (reason required) | A AdminAccessMatrix, B roles 1 | — | A ReservationConstraints | A simultaneousTransitions… | A aRetriedTransition…, Idempotency | A (stock released) | B admin F |
| Ready → payment → pickup | A AdminReservationApi lifecycle, ManualPayment, OnlinePayment, B admin F | A (PAID required, overpayment refused) | A | — | A PaymentLedger (append-only) | A twoDifferentFullPaymentsRace… | A concurrentPaymentsWithTheSameKey… | A (stock deducted once, sale movement) | B admin F |
| Expiry (3-day hold, 24 h reminder) | A ReservationExpiry, PickupHoldPeriodApi | U StoreDefaults | n/a | n/a | — | — | A (expiry idempotent via scheduler) | A | **GAP** (no browser check of "expired") |
| Customer cancellation | A (customer endpoint), B customer-cancellation | B (reason) | A lookup identical 404 | — | — | — | — | A | B |
| Inventory consistency | A ReservationFlow (reserved = open reservations), AdminInventoryApi | A (reason + key, never negative) | A | — | A InventoryConstraints | A concurrentReductionsNeverOversell | A aRetriedAdjustmentIsAppliedOnce | A | B admin E |
| Product admin (create/edit/publish/SKU) | A AdminProductApi, B admin D | A, ProductSkuRequired, CatalogConstraints | A | — | A (DB checks, V29) | A (version 409), B admin D stale edit | A (idempotent create) | A | B |
| Category admin | A AdminCategoryApi, B admin C | A validationReportsEveryFieldIssue | A | — | A (dependants block removal) | A (stale version 409) | A duplicateSlug / idempotent create | A | B |
| Images / receipts (R2) | A UploadLifecycle, AdminProductImage, B admin D | A (type by signature, size) | A (only requester completes) | — | A UploadCleanup, abandoned uploads | A simultaneousCompletions… | A (same key reuses intent) | A | B admin D; **GAP**: rejection and EXIF in browser |
| Pickup settings | A PickupSettingsApi, PickupHoldPeriodApi, B admin H | A | A | — | — | A (version) | — | A, decisions-verify | B admin H |
| Payment method configuration (MonCash/NatCash, Stripe off) | A ManualPaymentApi, OnlinePayment, B manual-payments | A | A, B manual-payments 7–10 | — | A (ledger triggers) | — | A | A | B |
| Authentication (password, OAuth/PKCE, recovery, MFA) | B e2e:real, oauth, oauth-callback, A SupabaseJwks, StaffMfaApi | B auth-flows | A Security, IdentityRoleSync | B oauth-callback (expired session) | — | — | B (code used once) | A | B |
| Customer / staff boundaries, roles | A AdminAccessMatrix (every endpoint × role), B roles, admin A | — | A, B | — | — | — | — | A | B |
| Localization fr / ht | U dictionaries (shape, placeholders), B every suite in ht | — | — | — | — | — | — | — | B; native review **open** |
| Responsive 390 / 1280 | B public-surface 1, admin I, accessibility | — | — | — | — | — | — | — | B; **GAP**: no visual baseline |
| Accessibility | B accessibility (axe, fr/ht, 390/1280), S a11y | — | — | — | — | — | — | — | B |
| Error handling, recovery | A RequestLoggingAndErrorContract, B public-surface 10, order-journey 6 | — | — | B | **GAP**: DB/API down mid-write in browser | — | — | — | B |
| Notifications and audit | A NotificationFlow (28), AccountNotification, everySensitiveStepLeavesAnAuditEntry | — | — | A RetryPolicy, outbox | A Outbox, Deduplication | — | A Deduplication | A | B admin notifications (not in acceptance) |

**Reservation lifecycle (section 4 of the brief): verified invariants.** Double accept or any conflicting transition: exactly one wins (`simultaneousTransitionsOnOneReservationLetExactlyOneWin`,
`conflictingTransitionsOnOneReservationAreSerialised`); a plain repeat is a 409, a retry with its key returns the original result; stock: twenty buyers for five units, reserved stock
always equals open reservations, release on reject/cancel/expire, deduction exactly once at collection; money: per-currency totals and settlement, overpayment refused, racing payments,
append-only ledger; audit entry with actor and status change for every sensitive step; notifications through the outbox, deduplicated. Each is asserted on **persisted** data
(repositories / SQL), not only on HTTP answers. The browser journey (admin F, order-journey 5) re-reads the API after each step.

## 3. Gaps and risk (ranked)

| # | Gap | Risk | Plan |
|---|---|---|---|
| GAP-1 | Real-stack browser acceptance (816 checks) and the auth suites never ran in CI; no release gate; web deployment manual | **High**: regressions and broken deployments reach users (proven by the dev incident) | **Done in increment 1**: `e2e/stack/full-regression.sh` + `full-regression.yml` (below) |
| GAP-8 | No web deployment workflow; no post-deployment smoke | **High** | Increment 2: deploy workflow (owner authorization for credentials) whose last step is `cf-smoke` + the public suite against the deployed URL, blocking on failure |
| GAP-2 | Chromium only | Medium: Safari is common on phones in Haiti | Increment 3: Firefox and WebKit projects in `playwright.config.ts` for `e2e/spa`; port the critical customer journey to `@playwright/test` so it runs on all three |
| GAP-9 | Acceptance suites: ~475 fixed waits, custom runner without traces | Medium: slow, timing-dependent, hard to debug | Increment 3: migrate journeys to `@playwright/test` (web-first assertions, traces, parallel workers with per-worker data), suite by suite, the old one kept until the new one has passed against the same stack |
| GAP-4 | No load baseline | Medium | Increment 4: k6 scenarios (catalog browse/search, reservation submit with idempotency keys, staff list) against the disposable stack; thresholds recorded from a baseline run, not invented |
| GAP-5 | No DAST | Medium | Increment 4: OWASP ZAP baseline (passive) on the web build and the API on the disposable stack; an API scan from the OpenAPI document; findings triaged before a rule is ignored |
| GAP-6 | No contract check web ↔ API | Medium: a renamed field breaks only at run time | Increment 5: snapshot the API's OpenAPI (springdoc) in the API CI; a web test validates the fixtures its unit tests use against that schema. Pact is not recommended here: one consumer, one provider, same owner — the schema check gives the same protection with no broker |
| GAP-7 | Real Stripe HTTP adapter untested at HTTP level | Medium (when online payment is enabled) | Increment 5: WireMock (test scope) standing in for `api.stripe.com`: session creation, retries, error mapping |
| GAP-3 | No visual regression | Low–medium | Increment 3: `toHaveScreenshot` for a few stable screens (home, product, cart, reservation confirmation, admin dashboard) on the deterministic seed, Chromium only, masks for dates |
| GAP-10 | Browser: expiry state, stored XSS, image rejection/EXIF, 2-pending-per-phone | Low–medium (API-tested) | With increment 3 |
| GAP-11 | API or DB down in the middle of a staff write (browser) | Low | With increment 3 (stop the API container between steps; assert the UI reports and nothing is duplicated after recovery) |

Tools from the brief **not** added, on purpose: REST Assured (MockMvc already drives the full Spring security chain in-process; a second HTTP client would duplicate ~40 classes
without catching anything new); H2 (forbidden: real PostgreSQL only); Pact (see GAP-6).

## 4. Recommended architecture

* **API:** keep JUnit 5 + Testcontainers PostgreSQL + MockMvc; Mockito only for collaborators outside the unit (never the business logic under test); WireMock for outbound HTTP.
* **Web:** Vitest for logic and components; `@playwright/test` as the single browser runner (stubbed specs in CI on every push; real-stack journeys in the full regression);
  axe-core inside the browser specs; screenshot assertions for a small stable set.
* **One disposable stack** for every real-stack check: `e2e/stack/local-supabase.sh` (Supabase CLI Auth + Mailpit, throwaway staff identity) → `up.sh` (PostgreSQL, MinIO, API jar,
  production web build on the Cloudflare static-assets runtime) → suites → `down.sh`. No hosted service, no production data, keys generated per run.
* **k6** and **ZAP** run against that same stack, as separate scheduled jobs.

## 5. CI workflows and quality gates

| Workflow | Trigger | Content | Blocks |
|---|---|---|---|
| `Web CI` (`ci.yml`, existing) | every push / PR | lint, typecheck, 677 unit tests, build, architecture, bundle secrets, npm audit, cf-smoke, SPA Playwright (Chromium) | merge |
| `API CI` (API repo, existing) | every push / PR | `mvn test`: 779 unit + Testcontainers integration tests | merge; API deploy (`deploy-dev.yml` `needs: test`) |
| **`Full regression`** (`full-regression.yml`, new) | PR to `main`, push to `main`, nightly, manual (`api_ref`) | the disposable stack + acceptance (8 suites) + auth suites + full-stack spec; artifacts: summary, acceptance report, Playwright HTML report and traces, screenshots, API/web logs (14 days) | merge to `main` (make it a required check), and any production deployment |
| Cross-browser (planned, increment 3) | PR to `main`, nightly | SPA + critical journey on Firefox and WebKit | merge |
| Security (planned, increment 4) | nightly, manual | ZAP baseline, npm audit, dependency review | release when High findings are open |
| Performance (planned, increment 4) | nightly, manual | k6 against the disposable stack, thresholds from the baseline | release on regression beyond threshold |
| Post-deployment smoke (planned, increment 2) | after each deployment | cf-smoke + public suite against the deployed URL | marks the deployment failed; rollback per `docs/deployment.md` |

**Acceptance criteria for a release:** Web CI, API CI and Full regression green on the same commits (web + API ref); no suite BLOCKED in the acceptance report; no open High
security finding; post-deployment smoke green. A suite that cannot run is reported as such, never as a pass.

## 6. Running and reading the results

```bash
# fast (seconds to minutes)
npm run check:all                         # web: typecheck, lint, unit, architecture
(cd ../ana-depot-api && ./mvnw test)      # API: unit + Testcontainers integration (needs Docker)

# full regression (about 40 min; Docker, Supabase CLI, Java 25, Node 24, Playwright Chromium, API jar)
(cd ../ana-depot-api && ./mvnw -DskipTests package)
npm run test:full-regression              # = bash e2e/stack/full-regression.sh
```

Results: `$E2E_STATE_DIR/summary.md` (one row per suite), `results.tsv`, per-suite logs in `$E2E_STATE_DIR/logs`, screenshots in `artifacts/`, the acceptance report in
`e2e/report/chromium-acceptance.md`, Playwright HTML report in `playwright-report/` (`npx playwright show-report`) and traces in `test-results/`. In CI the same files are the
run's artifact and the summary table is on the run page.
