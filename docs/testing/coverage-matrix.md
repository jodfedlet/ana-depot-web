# Coverage matrix

Which layer verifies each journey group of [journeys.md](journeys.md), and what is not automated. ✔ = covered by at least one executed test of that layer; — = not applicable or
not the right layer; **GAP** = should be covered and is not.

| Group | Web unit | API unit | API integration (PostgreSQL) | Contract | Browser stubbed | Browser real stack (UI + API + DB) | a11y | Visual | Perf | Security |
|---|---|---|---|---|---|---|---|---|---|---|
| A Public storefront | ✔ | ✔ search query | ✔ catalog, search, rate limit | ✔ | ✔ routing, SEO, smoke | ✔ public-surface, order-journey | ✔ | ✔ home, catalog, PDP | ✔ k6 browse/search/detail | ✔ ZAP, hostile input |
| B Pricing and currency | ✔ money, pricing, cart | ✔ Money, ProductPricing | ✔ snapshots, per-currency totals | ✔ | — | ✔ journeys (DB prices), order-journey §8 | — | ✔ prices on PDP/cart | — | ✔ client never sends a price |
| C Cart | ✔ cart, cart-check | — | ✔ cart check endpoint | ✔ | — | ✔ order-journey §2–3, journeys | ✔ | ✔ cart | — | — |
| D Reservation lifecycle | ✔ pending-submit, idempotency | ✔ Reservation | ✔ flow, constraints, idempotency, concurrency, expiry, lookup | ✔ | — | ✔ journeys (DB), full-stack, order-journey, cancel | ✔ | ✔ confirmation | ✔ k6 reserve, concurrency | ✔ IDOR 404, rate limit |
| E Admin reservations | ✔ access | ✔ StaffRole | ✔ admin API, access matrix (every endpoint × role) | ✔ | ✔ admin-entry | ✔ admin §F, roles, full-stack | ✔ | — | ✔ k6 staff list | ✔ access matrix |
| F Product admin | ✔ product/category forms | — | ✔ admin product/category, constraints | ✔ | — | ✔ admin §C–D | ✔ | — | — | ✔ |
| G Inventory | — | ✔ InventoryItem | ✔ inventory API, constraints, concurrency | ✔ | — | ✔ admin §E, journeys (DB stock) | — | — | ✔ concurrency | — |
| H Auth | ✔ auth helpers, store, callback | ✔ IdentityRoles | ✔ security (JWT), role sync, MFA, recovery | — | ✔ auth-stub, admin-entry, oauth-list, unavailable | ✔ auth-real, oauth, oauth-callback, app-context, team | ✔ auth pages | — | — | ✔ ZAP, forged tokens |
| I Storage | ✔ upload | ✔ R2Presign, sanitizer | ✔ MinIO lifecycle, cleanup | ✔ | — | ✔ full-stack storage, admin §D | — | — | — | ✔ type/size/signature |
| J Payments | ✔ payments | ✔ Stripe HTTP (WireMock) | ✔ online, manual, ledger, dedup | ✔ | ✔ stripe-mocked | ✔ stripe-local-fake, manual-payments | ✔ | — | — | ✔ webhook signature |
| K Settings | ✔ pickup form, store settings | ✔ StoreDefaults | ✔ pickup, hold, terms | ✔ | — | ✔ admin §H, manual-payments | ✔ | — | — | ✔ access matrix |

## Gaps (not automated)

| # | Gap | Risk | Why not yet / next step |
|---|---|---|---|
| G-1 | Browser view of an EXPIRED reservation (D-07) | low (API-tested) | needs a clock control in the API for browser runs; add a journey once the expiry job can be triggered for a test reservation |
| G-2 | Database or API stopped in the middle of a browser write (D-04) | low–medium | add a journey that stops `ana-e2e-pg` between steps and asserts the UI reports and nothing is duplicated after recovery |
| G-3 | Image rejection message and EXIF stripping seen in the browser (I-03) | low (API-tested) | extend the admin §D section with a renamed non-image and an EXIF-carrying JPEG |
| G-4 | Real Cloudflare R2 (I-06) | medium before launch | `api-r2-real` exists; it needs a dedicated R2 test bucket and credentials, which this environment does not have: **NOT RUN** |
| G-5 | Stripe test mode against the real Stripe API | medium when online payment is enabled | the HTTP client is tested with WireMock and the flow with a local fake; a run against Stripe test mode needs the owner's test keys |
| G-6 | Native review of Haitian Creole | product risk | not automatable; dictionaries are checked for completeness only |
| G-7 | Firefox and WebKit on the real stack | medium (Safari on phones) | the projects exist (`--browser firefox,webkit`); run them as part of the nightly once the browsers are installed in that environment |
| G-8 | Web component coverage (screens) | medium | web line coverage is 35 % (pure logic well covered, screens exercised by browser suites only); add component tests per screen |

## Quality gates

| Measure | Target (brief) | Gate in this repository | How it is measured |
|---|---|---|---|
| Critical business journeys with automated coverage | 100 % | every journey A–K has at least one executed test; gaps above are listed, none is a whole journey | [journeys.md](journeys.md) |
| Critical E2E scenarios passing | 100 % | any failed suite fails the run (exit 1) | runner summary |
| Backend coverage, overall | ≥ 80 % | JaCoCo floor: line 93 %, branch 76 %, instruction 92 %, method 94 % | `coverage-gate` |
| Backend business logic | ≥ 85 % | covered by the floors above (the core is the best-covered part) | JaCoCo |
| Frontend business logic | ≥ 80 % | **not met**: floor 35 % lines (measured); see G-8 | Vitest V8 |
| Critical accessibility violations | 0 | any axe violation of the WCAG A/AA tags fails | a11y-spa, a11y-stack, acceptance a11y |
| Critical security vulnerabilities | 0 | any High ZAP alert, or Medium not accepted with a reason, fails; `npm audit --audit-level=high` | `audit:deps`; zap-baseline once the optional tooling is adopted |
| Unauthorized admin operations | 0 | every endpoint × role | AdminAccessMatrixIntegrationTest, roles |
| Duplicate reservation creation | 0 | idempotent submits | IdempotencyIntegrationTest, concurrency |
| Inventory overselling | 0 | | ConcurrencyIntegrationTest, order-journey §7, concurrency |
| Critical API baseline latency | ≤ 1 s | k6 thresholds p95 < 1000 ms, p99 < 2000 ms per scenario, errors < 1 % | k6-baseline (optional tooling; not measured by the mandatory regression) |

Coverage percentages are never raised by excluding code. Exclusions: test files, type declarations, `src/lib/api/fixtures.ts` (test data). A floor is raised when coverage rises.
