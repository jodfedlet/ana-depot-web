# Business journey inventory

Every critical journey has an identifier, its actor, preconditions, actions, expected results at three levels (UI, API, database), negative and security cases, and the
automated tests that cover it. Test references:

* **API** = an integration test class of `../ana-depot-api` (`*IntegrationTest`, real PostgreSQL, real security chain), **U-API** = an API unit test;
* **U** = a Vitest file under `src/`;
* **J** = `e2e/journeys/*.spec.ts` (framework, real stack, UI + API + DB); **FS** = `e2e/spa/full-stack.spec.ts`;
* **ACC** = the Chromium acceptance runners, by suite and section: `public-surface §n`, `order-journey §n` (`e2e/storefront`), `admin §X` (`e2e/admin/run.mjs`), `roles §n`,
  `cancel §n`, `manual-payments §n`, `payment-messaging`, `a11y`;
* **SPA** = `e2e/spa/*.spec.ts` (stubbed API); other suites by runner id (`pwa`, `auth-real`, `oauth-callback`, `notifications`, `team`, `stripe-local-fake`, `stripe-mocked`…).

Runner ids are listed by `npm run test:list`. **GAP** marks what is not automated; [coverage-matrix.md](coverage-matrix.md) summarizes the gaps.

## A. Public storefront

Actor: anonymous visitor (fr or ht, 390 px or 1280 px). Precondition: seeded stack (`e2e/storefront/seed.py`), or the stubbed catalog for SPA specs.

| ID | Objective | Actions → expected UI / API / DB | Negative and security | Tests |
|---|---|---|---|---|
| A-01 | Home, navigation, direct URLs, refresh (A1, A2, A23, A24) | open `/` and every public route directly and after reload, in each language → the page renders its content, its `<h1>` and its head at one address; former `/fr|ht|en` addresses redirect to it; unknown paths are real 404s (also on a host without rewrite rules) | unknown product → 404 page; no broken internal link | SPA routing.spec, smoke-routing; static-host-smoke (cf-smoke); `npm run test:regression` (routing, hosts, legacy); ACC public-surface §1, §2; U app/router/legacy, hosting |
| A-02 | Language switching and localization fr/ht/en; missing translations (A3–A6) | switch Français/Kreyòl/English → same address, query and typed input, no reload; choice kept (and saved to the account when signed in) | a missing key fails `tsc` (ht and en typed against fr); placeholders identical; public pages never receive admin wording | U i18n/i18n, i18n/locale, i18n/no-locale-urls, i18n/storefront-messages; `npm run test:regression` (language); ACC every suite in ht (order-journey §9, cancel §3, admin §I); native Creole review **open** (not automatable) |
| A-03 | Catalog, categories, pagination (A7, A8, A15) | `/products`, category pages, 12 per page → API pages (`page,size`), server-side filtering | a test never assumes page 1 (searches) | API PublicCatalogApi; ACC order-journey §1; U lib/catalog-query |
| A-04 | Search: results, none, special characters, accents (A9–A12) | `?q=` → PostgreSQL full-text through the API; no client-side search of a downloaded catalog | empty result state; `%`, quotes, `<script>` inert; accents and Creole words match; rate-limited | API CatalogFullTextSearch (21 cases), CatalogSearchPlan, CatalogSearchRateLimit; U-API SearchQueryTest; ACC public-surface §7 (hostile input), order-journey §1 |
| A-05 | Filtering and sorting (A13, A14) | category attribute filters, currency filter, price range only with a currency, price sort grouped by currency → API parameters | invalid parameters ignored or refused by the API | U lib/catalog-query; API PublicCatalogApi |
| A-06 | Product detail, images, availability, out of stock, visibility (A16–A20) | PDP shows name, per-currency price of the chosen currency, specs from category attributes, images from storage, availability | out of stock: no add-to-cart; inactive product: 404; staff figures (`onHand`, `reserved`) never public | API PublicCatalogApi, PublicApi; ACC order-journey §1, §3, admin §D (storefront visibility); J customer-reservation |
| A-07 | SEO metadata (A21) | prerendered public heads, canonical/hreflang, sitemap, robots; `noindex` on private routes | no private route in the sitemap | U lib/seo, components/seo; SPA seo-pwa.spec |
| A-08 | Responsive layouts (A22) | 390 and 1280 px without horizontal overflow, 44 px targets | | ACC public-surface §1, §9, admin §I; visual (7 baselines, desktop + mobile) |
| A-09 | Network and API failures (A25) | API down or 5xx → localized error with a reference, retry recovers; no blank page | errors never swallowed; no secret or token in messages | ACC public-surface §10; observability §4–5; U components/ui/api-error, lib/api/errors, app/router/route-error |

## B. Pricing and currency

Actor: visitor and staff. Invariants: one price set per currency, no conversion, no cross-currency arithmetic, the server prices every line.

| ID | Objective | Actions → expected UI / API / DB | Negative and security | Tests |
|---|---|---|---|---|
| B-01 | Retail, sale, wholesale in HTG and USD (B1–B6) | product with HTG and USD sets → PDP/cart show the chosen currency's own figures; wholesale tier applies from its quantity | sale above retail refused; tiers must decrease | U-API ProductPricingTest, MoneyTest; U lib/catalog/pricing, lib/money; ACC order-journey §8, admin §D; J customer-reservation (HTG 1 250,00 and USD 9,50 of one product) |
| B-02 | Formatting and decimals (B7, B8) | `formatMoney` with ISO code; decimal-exponent parsing (no `x * 100`) | | U lib/money, lib/api/decimal, lib/admin/money |
| B-03 | Zero, invalid, missing currency (B9, B10) | admin form refuses zero/negative/invalid prices; a product without a currency set is not offered in it | missing currency never generated | U lib/admin/product-form; API AdminProductApi (`duplicatePricingForTheSameCurrencyIsRejected`), CatalogConstraints |
| B-04 | Consistency catalog → PDP → cart → reservation (B11–B13) | the reservation line stores the server's unit price, currency, pricing kind | the client never sends a price | J customer-reservation (DB `reservation_lines`: USD 9.50 RETAIL); API ReservationFlow, OnlinePayment (`theAmountComesFromTheBackendNeverFromTheClient`); U lib/api/cart-check |
| B-05 | Price change between browsing and checkout; snapshot (B14, B15) | staff changes the price → cart check shows the new price before submit; an existing reservation keeps its snapshot | | J customer-reservation ("a price change after reserving never alters the reservation's snapshot", DB checked); API ReservationFlow; U lib/api/cart-check |
| B-06 | No automatic conversion; currency switch keeps the cart (B16, B17) | switch HTG/USD → lines keyed per currency, nothing converted, totals per currency | `addMoney` throws on mixed currencies; the stock cap counts HTG+USD lines together | U lib/cart, lib/money; ACC order-journey §8, public-surface §4; API `aCurrencyTheProviderCannotProcessIsRefusedAndNeverConverted` |

## C. Shopping cart

Actor: visitor. State: `localStorage` `ana.cart.v4` (the only storefront browser state).

| ID | Objective | Actions → expected | Negative | Tests |
|---|---|---|---|---|
| C-01 | Add, remove, update, several products, same product again (C1–C5) | totals per currency update; the same product+currency merges into one line | | U lib/cart; ACC order-journey §2; J customer-reservation |
| C-02 | Persistence across refresh and routes (C6–C8) | cart survives reload and navigation; offline the cart is an estimate | | ACC order-journey §2; pwa §C |
| C-03 | Unavailable product, insufficient stock, concurrent stock change (C9, C10, C18) | cart check against the API marks lines unavailable / capped before submit | the server refuses what the cart allowed if stock changed meanwhile | U lib/api/cart-check; ACC order-journey §3, §7; API ConcurrencyIntegrationTest |
| C-04 | Price change and currency consistency (C11, C12) | see B-05, B-06 | | U lib/api/cart-check, lib/cart |
| C-05 | Invalid, zero, maximum quantity; empty cart (C13–C16) | zero removes; invalid refused; cap at stock and minimum order; empty state with a way back | | U lib/cart; ACC order-journey §2, §3 |
| C-06 | Recovery after failed requests (C17) | cart check fails → retry; the cart is not lost | | ACC public-surface §10, order-journey §6 |

## D. Customer reservation lifecycle

Actor: guest (or signed-in customer). Preconditions: pickup configured, product in stock. Flow: pending → confirmed → preparing → ready → paid → collected.

| ID | Objective | Actions → expected UI / API / DB | Negative and security | Tests |
|---|---|---|---|---|
| D-01 | Create, validate, submit, persist, confirm (D1–D5) | contact → pickup → verification → submit → confirmation page with the server's reference; API status PENDING_REVIEW; DB `reservations`, `reservation_lines` (quantity, currency, unit price, kind), `inventory_items.reserved` += quantity | invalid phone/name refused with field messages; terms acknowledgement required when configured | J customer-reservation (UI + staff API + DB); FS customer; ACC order-journey §4; API GuestReservationApi, TermsAcknowledgementApi |
| D-02 | Duplicate submission, idempotency, retry after timeout (D6, D7, D14) | double click / network loss → one reservation (same `Idempotency-Key` reused) | concurrent identical keys → one effect | U lib/reservations/pending-submit, lib/api/idempotency; ACC order-journey §6; API IdempotencyIntegrationTest; concurrency suite (idempotent submits) |
| D-03 | Insufficient stock, invalid product, invalid currency, price change (D8–D11) | API 409/422 with stable codes, localized message, nothing persisted | inactive product cannot be quoted; a currency the product has no price in is refused | API GuestReservationApi, ReservationFlow (`duplicateLinesForTheSameProductAndCurrencyAreRejected`, `duplicateSkuIsRejectedAndInactiveProductsCannotBeQuoted`); ACC order-journey §3 |
| D-04 | Database failure and network interruption (D12, D13) | a failed write leaves stock untouched (transaction); network error in the browser → retry without duplicate | | API ReservationConstraints (`failedReservationLeavesStockUntouched`); ACC order-journey §6; **GAP**: database stopped during a browser submit |
| D-05 | Retrieval and status visibility (D15, D16) | tracking with reference **and** phone → `CustomerReservationView` (no internal notes, staff names) | unknown reference and wrong phone give the identical 404; brute force rate-limited | J customer-reservation (new browser context); ACC public-surface §8, order-journey §5; API ReservationLookupApi, ReservationRateLimit |
| D-06 | Customer cancellation (D17) | pending/confirmed → cancel with reason → status CANCELLED, stock released | ready: told to contact the store | ACC cancel §1–3; API ReservationFlow (`rejectingCancellingAndExpiringReleaseTheReservedStock`) |
| D-07 | Expiry (D18) | ready reservation past its 3-day hold → EXPIRED once, stock released, customer told; 24 h reminder once | nothing else expires; no expiry invented without a hold period | API ReservationExpiry (`aReservationPastItsDeadlineExpires…_onceOnly`, `nothingElseExpires…`), PickupHoldPeriodApi; **GAP**: browser view of an expired reservation |
| D-08 | Another customer's reservation (D19) | another phone or account → identical 404 | IDOR | API ReservationLookupApi, OnlinePayment (`onlyTheOwnerCanOpenOrReadAPaymentAndEveryMissIsTheSame404`); ACC public-surface §8 |
| D-09 | Concurrent reservations (D20) | 20 buyers for 5 units → exactly 5 succeed, never oversold | | API ConcurrencyIntegrationTest (`twentyCustomersCompeteForFiveUnits`); ACC order-journey §7; concurrency suite |

## E. Administrator reservation management

Actor: staff (OWNER, MANAGER, STAFF). Precondition: a signed-in team member (Supabase identity + server-side `staff_members` row).

| ID | Objective | Actions → expected | Negative and security | Tests |
|---|---|---|---|---|
| E-01 | Sign in, list, filter, sort, paginate, detail (E1–E6) | `/admin/reservations` from the API; filters/sort/pages are API parameters | | ACC admin §F, observability §2; FS staff; API AdminReservationApi |
| E-02 | Accept, reject with reason, notes, ready, collect (E7–E12) | each step re-read from the API; collect needs PAID and deducts stock once; internal notes never reach the customer | reject without reason refused | FS staff (confirm → note → prepare → ready → cash → collect; rejection releases stock); ACC admin §F, order-journey §5; API AdminReservationApi |
| E-03 | Invalid transitions, duplicate and concurrent acceptance (E13–E16) | 409 on a stale version; concurrent transitions: exactly one wins | | API ConcurrencyIntegrationTest (`simultaneousTransitionsOnOneReservationLetExactlyOneWin`), AdminReservationApi |
| E-04 | Inventory and ledger consistency, audit, notifications (E17–E20) | reserved = open reservations; per-currency ledger append-only; audit entry per sensitive step; e-mails through the outbox, once | | API ReservationFlow, PaymentLedger, Outbox, Deduplication, NotificationFlow; notifications suite (real SMTP to Mailpit) |
| E-05 | Unauthorized operations, every role × every endpoint (E21) | the server decides; menus mirror it | customer and anonymous: 401/403 on every staff endpoint | API AdminAccessMatrixIntegrationTest (every endpoint × role); ACC roles §1, §3, admin §A; FS authorization; U lib/admin/access |

## F. Product administration

| ID | Objective | Actions → expected | Negative | Tests |
|---|---|---|---|---|
| F-01 | Create, update, activate/deactivate, archive (F1–F4) | admin form → API → storefront visibility follows the status | only an unused draft can be deleted | ACC admin §D; API AdminProductApi (`onlyAnUnusedDraftCanBeDeleted`); J factories (create/retire through the API) |
| F-02 | Categories and their attributes (F5) | attributes drive the product form, specs and filters | duplicate slug 409; dependants block removal | ACC admin §C; API AdminCategoryApi (`duplicateSlugIs409AndIdempotentCreateReturnsTheSameCategory`); U lib/admin/category-form |
| F-03 | Pricing and inventory configuration (F6, F7) | price set per currency; stock registered separately | | ACC admin §D, §E; U lib/admin/product-form |
| F-04 | Images (F8) | see I-01 | | ACC admin §D; API AdminProductImageApi |
| F-05 | Invalid data, duplicate identifiers, validation (F9–F11) | every invalid field reported at once with stable codes; field messages in fr/ht | duplicate SKU/slug 409 | API AdminProductApi (`duplicateSkuAndSlugAreConflicts…`), ProductSkuRequired, CatalogConstraints; U lib/admin/product-form |
| F-06 | Concurrent updates (F12) | stale `version` → 409, reload, nothing overwritten | | ACC admin §D (stale edit); API AdminProductApi |
| F-07 | Storefront after changes (F13) | price change visible to new carts; existing reservations keep their snapshot | | J customer-reservation (price snapshot); ACC admin §D |

## G. Inventory management

| ID | Objective | Actions → expected | Negative | Tests |
|---|---|---|---|---|
| G-01 | Initial stock, adjustments, history (G1, G2, G11) | register, ADD/REDUCE/RECOUNT with reason and required `Idempotency-Key`; movements newest first | | ACC admin §E; API AdminInventoryApi |
| G-02 | Reservation effect, release (G3, G4) | reserve holds, reject/cancel/expire releases, collect deducts once | | J customer-reservation (DB `inventory_items` on_hand 10, reserved 3); API ReservationFlow |
| G-03 | Concurrency, overselling, negative stock (G5–G8) | concurrent reductions never oversell; never negative | | API ConcurrencyIntegrationTest (`concurrentReductionsNeverOversell`), InventoryConstraints; concurrency suite |
| G-04 | Reconciliation and rollback (G9, G10) | reserved equals open reservations; a failed write rolls back | | API ReservationFlow, ReservationConstraints |

## H. Authentication and authorization

Real Supabase Auth (local GoTrue from the Supabase CLI, Mailpit). Throwaway identities per run; never a developer or production account.

| ID | Objective | Actions → expected | Negative and security | Tests |
|---|---|---|---|---|
| H-01 | Sign-up, verification, sign-in, sign-out, persistence (login, logout, session restoration) | real e-mails in Mailpit; session in Supabase cookies (never Web Storage) | invalid credentials uniform message; account existence never revealed | auth-real (59); auth-flows (recovery, resend, Creole); J auth-access (customer and staff e-mail/password through the UI, fr + ht, refresh, sign-out); U lib/auth/* |
| H-02 | OAuth / PKCE callback | real GoTrue codes, `next=` kept only when relative, code used once | open redirect replaced by `/account` | oauth (21), oauth-callback (27, includes service worker and refresh), admin-entry (provider buttons, S256 challenge), oauth-list; **real Google**: `npm run e2e:hosted:google` (owner-run on the deployed site, not automatable) |
| H-03 | Expired session, token refresh, expiry during an operation | expired session → sign in again; staff write after expiry → 401 handled | | oauth-callback (expired session); SPA full-stack/ACC order-journey §6 (expired staff access); U lib/auth/auth-store, lib/api/admin/access-recheck |
| H-04 | Protected routes, direct URL access, customer/admin separation, roles | `/admin` → sign-in with `next`; client gate is display only; the API authorizes | anonymous 401, customer 403 on every staff endpoint; forged/expired/wrong-audience JWT rejected | J auth-access (every auth/admin route is the app shell on direct load, customer refused, API 401/401/403/200 matrix, service worker on and off); admin-entry; FS authorization; ACC roles, admin §A; API SecurityIntegrationTest (`garbageExpiredWrongIssuerWrongAudienceAndForgedSignaturesAreAllRejected`), AdminAccessMatrix, IdentityRoleSync |
| H-05 | Staff second factor | TOTP enrolment and verification; recovery codes single use | API refuses a staff session without the second factor when required | team (stack-mfa); API StaffMfaApi, StaffRecoveryApi |
| H-06 | Supabase unavailable, network failure, configuration missing | 429 and network errors localized; missing config renders "authentication unavailable" (no inputs) | | auth-stub; auth-unavailable |
| H-07 | Application context | `/me` once per document; staff vs customer | | app-context (34) |

## I. Storage and media

Spring Boot owns object keys, presigned URLs, validation, finalization and metadata; the browser only PUTs to the presigned URL. Routine tests use MinIO (S3 protocol, **not** R2).

| ID | Objective | Actions → expected | Negative and security | Tests |
|---|---|---|---|---|
| I-01 | Ticket → PUT → complete → metadata → delivery → delete (I1, I6–I8, I15, I17) | staff requests a ticket; browser PUTs; API verifies the stored object; public URL serves it; delete removes the object | | FS storage; ACC admin §D; API AdminProductImageApi (`theWholeFlow_ticketUploadCompleteListReorderDelete_includingTheStoredObject`), R2StorageMinio |
| I-02 | Authorization (I2, I13, I14) | only staff with the permission; only the requester completes | anonymous/customer refused | API AdminAccessMatrix, UploadLifecycle; FS storage |
| I-03 | Type, signature, size validation (I3–I5, I10) | content type checked by file signature; size bound; a file that is not what was declared is rejected and deleted; EXIF stripped by re-encoding | | API AdminProductImageApi (`completingWithoutUploadingIsRefused_andAFileThatIsNotWhatWasDeclaredIsRejectedAndDeleted`), ImageIoSanitizer, ReceiptFile; FS storage (size, type, signature); **GAP**: rejection message in the browser |
| I-04 | Expired URL, interrupted upload, duplicate finalization, cleanup (I9, I11, I12, I17) | expired URL cannot complete; abandoned intents cleaned idempotently; simultaneous completions → one | | API UploadCleanup (`anExpiredPresignedUrlCannotBeCompleted…`), R2AbandonedUploadCleanup, UploadLifecycle; U-API R2PresignTest |
| I-05 | Storage failure (I16) | storage down → health DOWN, a clear error, nothing half-written | | U-API StorageHealthIndicatorTest; API ManualPaymentWithoutReceiptStorage |
| I-06 | Real Cloudflare R2 | the same lifecycle against a dedicated test bucket | | `api-r2-real` (R2RealIntegrationTest): **optional, needs dedicated R2 test credentials; NOT RUN without them** |

## J. Payment integration

Implemented: cash at pickup (staff records), MonCash/NatCash manual payments with receipt, Stripe Checkout (OFF by default). Upcoming methods are shown "bientôt disponible".

| ID | Objective | Actions → expected | Negative and security | Tests |
|---|---|---|---|---|
| J-01 | Available / upcoming methods, configuration | the backend states which options exist; pickup closed → none | | API OnlinePayment (`theBackendStatesWhichPaymentOptionsExistRightNow`); ACC payment-messaging, manual-payments §1–4; U lib/payments/* |
| J-02 | Stripe HTTP client | session creation form fields, idempotency key, error mapping, fail closed | no network when disabled | U-API StripeCheckoutGatewayHttpTest (WireMock, 7 tests) |
| J-03 | Payment creation, failure, retry, duplicates | one open session per reservation and currency; retry reuses the key; HTG never charged online | amount from the backend only | API OnlinePayment; stripe-mocked (UI, mocked API); stripe-local-fake (real API + local fake Stripe) |
| J-04 | Webhook signature, invalid payload, duplicate delivery | unsigned/invalid → rejected, nothing changes; duplicates post exactly one payment | | API OnlinePayment (`webhooksWithoutAValidSignatureAreRejectedAndChangeNothing`, `simultaneousDuplicateDeliveriesPostExactlyOnePayment`), Deduplication; stripe-local-fake §2–4 |
| J-05 | Status transitions, ledger, reconciliation | settles only its currency; PAID when all settled; append-only; reconciliation detects drift | cash overpayment refused | API PaymentLedger (`reconciliationDetectsADrift…`), ManualPaymentApi, AdminPaymentApi; ACC admin §F, manual-payments §5–10 |

## K. Administrative settings

| ID | Objective | Actions → expected | Negative and security | Tests |
|---|---|---|---|---|
| K-01 | Pickup address, instructions, schedule, hold period | saved bilingual settings; new reservations snapshot them, existing ones keep theirs | invalid settings refused with field codes; enabling needs the essentials | ACC admin §H; API PickupSettingsApi, PickupHoldPeriodApi, PickupPublicContactOptIn; U lib/admin/pickup-form, lib/pickup |
| K-02 | Payment settings (MonCash/NatCash numbers, Stripe state) | stored in store settings; snapshot on each reservation | invalid number cannot be enabled | ACC manual-payments (store settings), §7–10; API ManualPaymentApi |
| K-03 | Store configuration, terms, localization | terms versioned; bilingual texts | | API OrderTermsApi, TermsWithoutVersionApi; U features/admin/store-settings, config/terms |
| K-04 | Authorization and errors | only roles with the permission; 409 on stale version | | API AdminAccessMatrix; ACC roles |
