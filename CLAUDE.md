# ana-depot-web — Ana Dépôt (storefront + administration)

@AGENTS.md

Static single-page app: Vite 8, React 19, React Router (data router, lazy routes), TanStack Query 5, TypeScript strict, Tailwind v4. No server runtime: the browser calls the Spring Boot API directly at `VITE_API_BASE_URL` (no proxy, no `/api` route on the site). Single seller, physical goods, **general merchandise** (never position it
as a furniture/hardware/household specialist — the hero and home must stay category-neutral). Currencies: **HTG and USD** (decided).
**Retail + wholesale** (per-product quantity price tiers, never wholesale-only). **Commerce model: online store (owner, 2026-12-10), not a reservation service.**
Customer orders online → chooses home delivery (where a store zone covers the address) or store pickup → chooses a payment method the SERVER offers (card with hosted Stripe Checkout when configured, MonCash/NatCash by receipt checked by staff, cash on delivery, cash at pickup — online payment and paying later COEXIST: never make online payment mandatory or let a provider outage block cash orders) → the store prepares → delivers or hands over. Delivery is OFF until staff switch it on and create zones; never promise it, a fee or a method the API did not return. The API and some code names still say "reservation": it is the customer's ORDER; user-facing words say order. Launch market Haiti; languages `fr`, `ht` and `en` (interface); store content is written in `fr` and `ht`.
The **customer storefront is connected to the real backend** (`../ana-depot-api`, Spring Boot): catalog, search, pickup, cart checks, guest reservations, tracking, customer account (`docs/storefront-integration.md`). The **administration is connected to the real admin APIs** too (`/api/v1/admin/**`, Phase 4; `docs/admin-integration.md`). No demo business data is left.
Design: `docs/design-system.md` (read before changing UI). Business decisions still open: README.

## Commands
`npm run dev` (127.0.0.1:3000) `|build|lint|typecheck|test` · `npm run check:all` · `npm run check:architecture` (no Next, direct API origin only, no secrets in client config) · `npm run check:bundle-secrets` · `npm run test:regression` (the one-command gate for routing, language, sign-in and admin access on the production build and a real local stack; `--target local-dev|url`; needed before any change to routes, auth, hosting or i18n) · `npm run test:e2e:spa` (Playwright on the static build; serve it with `npx wrangler dev --config wrangler.dev.jsonc --port 4173`) · `node scripts/cf-smoke.mjs <url> --api=<origin>` · `node scripts/generate-sample-images.mjs` · deploy: `npm run cf:deploy:dev|cf:deploy:prod` (assets-only Workers `ana-depot-web-spa(-dev)`; read `docs/deployment.md` first; never deploy or move a domain without the owner's authorization).

## Architecture
- `src/app/router/routes.tsx` — the route table: **one URL per page, the same in every language** (`/admin`, `/products`, `/auth/login`; never `/fr/...`). `src/app/pages/…` = route components (store pages, `auth/*`, `admin/*` behind the client staff gate; a signed-out visitor goes to `/auth/login?next=<the page asked for>`, built only by `lib/auth/paths.ts`). `router/legacy.ts` answers the former `/fr|ht|en` addresses and aliases (`/admin/orders`, `/checkout`, `/account/orders`). `router/shell-paths.ts` lists the app's patterns; `vite/hosting.ts` turns them into what the static host serves: a real file per address without a parameter, rewrite rules only for parameter addresses, real 404s for everything else.
- `src/core/config/env.ts` — the ONLY reader of `import.meta.env` (validated, no fallback; invalid config = configuration error). `src/core/query` — TanStack Query client.
- Build: `vite.config.ts`, `vite/plugins.ts` + `vite/hosting.ts` (static files per address, `app-shell.html`, `404.html`, `_redirects`, `_headers`, `.hosting/manifest.json`, CSP meta tag, sitemap/robots), `vite/prerender-entry.ts`. SEO at run time: `components/seo/seo.tsx` (`<Seo level>`), `lib/seo/*`.
- `src/features/<area>` — screens: `home catalog product cart search reservations account auth info admin` (`admin/products`, `admin/categories` for catalog management).
  `src/components/ui|layout` — shared primitives. `src/lib` — pure logic/types. `src/i18n` — translations & helpers.
- **API boundary `src/lib/api/*`** (async, typed) is the only thing UI calls. Storefront: `public.ts` (one function per endpoint of `../ana-depot-api/docs/api.md`), `dto.ts`, `map-*.ts`, `*-hooks.ts`, `errors.ts`. **Never add a field, endpoint or status the API contract does not have; never send a price; never search/filter a downloaded catalog; never show success before the server confirmed.** Public reads use the anonymous client (no token). Staff calls live in `lib/api/admin/*` (`signedInClient`, typed DTOs, one function per staff endpoint, `useAdminResource`/`useAction`, idempotency keys via `lib/api/idempotency.ts`); the storefront must not import them. The only storefront browser state is the cart (`ana.cart.v4`) and tab-scoped sessionStorage (`lib/reservations/access-store.ts`, `pending-submit.ts`).
- **Authentication is real Supabase Auth** (`@supabase/ssr` cookies; `src/lib/auth/*`). There are NO demo sessions any more —
  never reintroduce a fake sign-in, a "local session", or a success that Supabase did not confirm. Full guide: `docs/authentication.md`.
  - Identity ≠ authorization. Supabase says WHO; the backend (`GET /api/v1/me` → `staff`) says what they may do. The client admin gate in `features/admin/admin-gate.tsx` is display state only (default deny; backend unreachable ⇒ denied); the API authorizes every protected operation. Account pages: `features/account/account-gate.tsx`. Never use `user_metadata` for authorization.
  - The one authorization boundary is `lib/auth/authorization.ts` (`canAccessAdmin`, `hasPermission`). Roles/permissions are an open business decision: do not invent them.
  - The client session mirror is `lib/auth/auth-store.ts` (`useSession()`): "loading" until Supabase confirms; never "signed in" from a raw cookie.
  - **Auth UI = the Supabase UI "password-based-auth" block, source-copied in `src/components/auth-block/`, its card/input/label/button are the registry's shadcn files in `auth-block/ui/` (routes `/auth/{login,sign-up,sign-up-success,forgot-password,update-password,error,callback}`).**
    The block's forms call `supabase.auth.*` directly like the registry source (no auth wrapper/abstraction, no custom validation); `docs/authentication.md` maps every file to its official source and lists the deviations (i18n, branding, gaps). Social sign-in = the `social-auth-nextjs` block's `signInWithOAuth`, generic and INSIDE the sign-in/sign-up card (`auth-block/oauth-provider-buttons.tsx`: one list-driven component, never a per-provider component or a card of its own; metadata in the single table `lib/auth/oauth-providers.ts`). Which providers: those the Supabase project reports enabled (`lib/auth/auth-methods.ts`, run time, `/auth/v1/settings`) intersected with the owner's optional `VITE_AUTH_OAUTH_PROVIDERS` allow-list/order (build time); a closed registration shows `SignUpClosed`, never a form Supabase would refuse. The way into the administration is `/admin` (footer link for everyone; Account/mobile menu entries only for team members via `lib/auth/use-admin-entry.ts`); administrators are Supabase users with `app_metadata.roles` containing `admin` (the API synchronizes them on sign-in), never provisioned from this app: owner guide = README section 6. Never write another sign-in/sign-up/recovery form, never add `@supabase/auth-ui-react`, never link to a hosted login or the dashboard. Invalid/missing config renders `AuthUnavailable` (no inputs).
  - Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` or `VITE_SUPABASE_ANON_KEY` (public), and build-time public `VITE_API_BASE_URL`. This is the single API origin; browser calls go directly to Spring Boot. There is no `API_BASE_URL` Worker binding or server-side Spring business request. Backend CORS and storefront CSP must allow the exact configured origins. The service-role key is never used by this app.
  - Privacy: never show whether an address has an account (sign-up/sign-in/recovery/resend are uniform; `user_already_exists` counts as success). Callback redirects are RELATIVE.
  - Checks: `npm test` (mocked/unit), `npm run e2e:stub` (fake Supabase), `npm run e2e:unavailable` (config missing), `npm run e2e:real` (local Supabase + real API; see `docs/authentication.md` and `../ana-depot-api/docs/local-supabase.md`).
  - **Observability (`docs/observability.md`):** browser API requests use direct backend URLs in Network and send `X-Correlation-Id`; inspect status/duration in browser diagnostics and correlate the ID with API logs. There is no server; never add a proxy, a Worker script or a relative `/api` request; never log tokens/bodies/query values/identifiers; never swallow an error silently. Error screens show a localized safe message and optional reference only (`ApiErrorState`). Private routes prefetch on intent only (`components/navigation/link.tsx`).
  - `src/lib/api/http.ts` is the typed client for the real API. Admin pages never keep business data in the browser (no demo store, no localStorage records).

## Reservation and admin domain (the part that must stay correct)
- The BACKEND is the rule engine: statuses, `allowedActions`, prices, stock, balances. The UI never recomputes a business rule, never shows success before the server confirmed, and never invents a role,
  refund, cancellation policy, expiry or FX conversion. Flow: pending → accepted → preparing → ready (to collect, or to send and then out for delivery) → collected/delivered; reject/cancel need reasons; cash is recorded only while READY (card, chosen at checkout, can be paid at once); collect needs PAID and deducts stock once; cancelling keeps payments on the ledger (no refund flow).
- Staff calls: `lib/api/admin/*` (see above). Writes use `useAction` (one in-flight write) and optimistic concurrency by `version` (409 `concurrent_update` ⇒ reload the record, say nothing was overwritten);
  an uncertain retry (timeout/network/≥502) of the SAME payload reuses its `Idempotency-Key` (payments, stock adjustments), a changed payload gets a new one.
- Errors: 401 ⇒ sign in again; 403 ⇒ fail closed (no data); 404/409/422 (`fieldProblems` marks inputs)/429/5xx all have fr, ht and en messages (`apiErrors.*`, `fieldErrors.*`): add every language with each new code.
- Pure, tested form logic: `lib/admin/{category-form,product-form,pickup-form,money,slug}.ts`. Customers: guests are corrected in place and never merged; registered customers are read-only (`customer_managed_by_owner`).
- **Pickup snapshots:** each reservation stores its own pickup snapshot; changing pickup settings only affects NEW reservations.
- **Customer vs staff data:** `lib/reservations/customer-view.ts` is the customer view model (from the API's `CustomerReservationView` via `lib/api/map-reservation.ts`); it cannot express internal notes/staff names. Guests need reference **and** phone (checked by the SERVER; `reservations/access-store.ts` keeps them for the tab only).
- A customer may cancel a pending/confirmed reservation from the tracking page (`canCancel` is the backend's answer; reason required). A cash payment above the balance is refused (`overpayment_not_allowed`). Card money on a rejected/cancelled/expired reservation shows "refund due" (refunds are made in the Stripe dashboard).
- Public pages must never receive administration wording: `getStorefrontMessages` (tested).
- Pickup disabled/not configured ⇒ the SERVER refuses (422) and the form is blocked too. MonCash/NatCash are offered only when the store saved a valid number (manual receipt checked by staff; no provider API). A frontend redirect is never proof of payment.
- Images: ticket -> direct PUT to the presigned URL (R2 in production, MinIO locally) -> complete.
- Browser suites: `npm run e2e:roles` (the three roles), `e2e:cancel` (customer cancellation), `npm run perf:concurrency` (contention invariants + read load), `npm run e2e:admin` (`e2e/admin/README.md`), `e2e:a11y` (axe, 390/1280, fr+ht), `e2e:team` (team invitations + staff second factor; needs the API with `ANA_STAFF_REQUIRE_MFA=true`, the other suites need it off).
- **Team and second factor:** `features/admin/team.tsx` (invite with a one-time code shown once, remove/restore access), `features/account/join-team.tsx` (code in the URL fragment), `features/admin/staff-mfa.tsx` (Supabase TOTP; the gate shows ONLY this step while `/me.mfaRequired`). Roles are fixed (D14): OWNER / MANAGER / STAFF; `lib/admin/access.ts` mirrors the server's endpoint table so menus and pages only offer what the role may do (the server decides). Second factor: recovery codes (`features/admin/security.tsx`, "I lost my authenticator" on the verification screen).

## Delivery domain
- Zones, fees, minimums, eligibility and the order total are the server's (`GET /store/delivery`, `POST /store/checkout-quote`); the browser never computes a fee. `expectedFee` is sent only so the server can refuse a changed fee.
- Storefront: `features/checkout/*`, `lib/delivery/*`, `lib/payments/methods.ts`. Admin: `/admin/delivery` (`features/admin/delivery-zones.tsx`, `delivery-zone-editor.tsx`, `lib/admin/zone-form.ts`), cash options in store settings (`checkout-settings.tsx`), `DISPATCH` / `DELIVERY_FAILED` actions follow `allowedActions`.

## Catalog domain
- Catalog data (storefront and admin) comes from the API; `lib/catalog/model.ts` keeps only `unitIds`/`PriceTier`/`Pricing`. Category `attributes` drive the product form, PDP specs and filters — never hardcode fields per category.
- Variants = combinations of the category's `variantAxis` CHOICE attributes; a variant's own price ignores the product sale price. Stock is registered per product/variant, separate from the product.
- Catalog lists paginate (12/page): tests must search (`?q=`) rather than assume a product is on page 1.

## Currency rules (HTG + USD, decided — do not re-ask)
- A product has one price set PER currency (see "Per-currency pricing" below); retail/sale/tiers of one set share its currency. `PricingSnapshot`, cart lines and reservation lines carry the currency.
- **No exchange rate, no conversion, no cross-currency arithmetic.** `addMoney` throws on mixed currencies; totals use `sumByCurrency` (cart:
  `cartSubtotals`, reservation: `totals: Money[]`). Never reintroduce a single `total`.
- **One reservation = exactly ONE currency (HTG or USD)** — decided 2026-12-09; the API refuses a mixed submission with 422 `mixed_currency` (API `be01961`). The cart
  may hold HTG and USD lines while browsing; checkout then asks the customer to choose one currency (nothing is converted, split or removed silently) and the submit
  is blocked until the cart has one currency. Totals/balances stay keyed by currency (one entry for a reservation).
- Payments: `recordPayment` needs `currency` (the reservation's currency); `balances(r)` is per currency; status is `paid` only when the balance is
  settled. Collection requires `paid`.
- Display always through `formatMoney`/`MoneyText`/`MoneyTotals`/`MoneyRows` (ISO code shown). Do not hand-format money, do not hardcode "HTG"/"USD".
  The only currency literals live in `SUPPORTED_CURRENCIES` (`lib/money.ts`) and `market.defaultProductCurrency` (form pre-selection).
- Catalog: `currency` filter; price min/max only with a selected (or the only) currency; price sort groups by currency. Admin reservation list has no amount sort.
- Money parsing uses decimal-exponent shifting (`majorToMinor`), not `x * 100`.

## Per-currency pricing (one product, many currencies)
- A product has at most one price set per currency (HTG, USD or both), each with its own retail, sale, minimum order and wholesale tiers; a variant may override retail per currency. Stock is ONE position shared by every currency. A missing currency is never generated.
- Customer view: `Product.offers` (one per currency; `price/pricing/...` are the primary-currency view) and `lib/catalog/offers.ts#inCurrency`. The cart keys lines per currency (`lineKey`) and caps the SUM of HTG+USD lines at the stock.
- Admin form: one price set per currency (`lib/admin/product-form.ts`), field errors keyed `prices.<CUR>.*`.

## i18n rules
- No user-facing literals in components: use `useT()` (`i18n/provider.tsx`; dictionaries load per locale via `i18n/dictionaries.ts`). `fr.ts` defines the shape; `ht.ts` is typed
  against it, so a missing key fails `tsc`. Keep `{placeholders}` identical (tested). Plural leaf = `{one, other}`.
- Admin-authored customer text is bilingual (`LText {fr, ht}`, `lib/localized.ts`) and resolved with `useLText()`. Customer-visible
  notes are written in the CUSTOMER's language (`reservation.locale`); templates in `lib/reservations/templates.ts`.
- **The language is state, never part of an address.** `i18n/preference.ts` decides it (chosen → saved → browser → English), `i18n/locale-store.ts` switches dictionaries in place (no navigation, no reload), `i18n/account-locale.ts` keeps a signed-in person's choice in their account. `?lang=xx` (e-mails, payment return) chooses a language and is removed. Links/routers: `@/components/navigation/link` `Link` and `use-app-router` (plain paths like `/products`); `no-locale-urls.test.ts` fails on any prefixed address. `fr.ts` defines the message shape; `ht.ts` and `en.ts` are typed against it.
- Dates: `i18n/format.ts` (Intl has no `ht`). Money: see "Currency rules" above — integer minor units + ISO code, never converted; sample prices are illustrative.
- Haitian Creole strings need native review before launch.

## Other rules
Never present mock behaviour as real. Don't invent addresses, hours, phones, policies, prices, reviews.
Tokens only (`globals.css`); no raw hex. Accessibility: labelled controls, 44px targets, focus visible, errors via `aria-describedby`.

## Static SPA rules
- Never reintroduce Next.js, OpenNext, a server runtime, a proxy, a relative `/api` URL or a fallback API origin (`check:architecture` fails CI). CORS problems are fixed in the API's allow-list, never by proxying.
- Only public values in `VITE_*`; never a Supabase secret/service-role key, DB URL, R2 or Stripe secret. Auth tokens stay in Supabase's cookie storage (`lib/auth/supabase-browser.ts`); never write them to Web Storage.
- New route: add it to `routes.tsx` (the hosting files and rules follow; a host configured through its API, such as Render, needs `scripts/render-configure.mjs` after a deploy that adds a parameter route); a private section also needs its prefix in `lib/security/headers.ts` (`no-store`) and `src/pwa/policy.js` (never cached). Pages set their head with `<Seo>`.
- The service worker never caches private sections or private API responses (`src/pwa/policy.js`, tested). The ONLY API answers it keeps are anonymous public catalog reads (products, categories) of the configured API, for at most 24 h, shown offline as saved data with availability "not checked" (`docs/pwa.md`, "Offline catalog policy"). Never widen that allow-list to pickup, payments, reservations, account or staff endpoints.

Backend instructions live in `../ana-depot-api/CLAUDE.md` (Ana Dépôt API; domain, schema and API contract in `../ana-depot-api/docs/`).
