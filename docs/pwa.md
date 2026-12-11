# Installable app (PWA) and offline behaviour

Ana Dépôt is installable (Android/desktop Chromium: install card; iPhone Safari: "Add to Home Screen" hint) and keeps a small, deliberate offline experience.
It is an online shop whose orders only exist on the server: offline never means "pretend". Nothing is queued, replayed or faked, and prices/availability read offline are always labelled as possibly old.

## Parts
| Piece | File |
|---|---|
| Web app manifest (`/manifest.webmanifest`) | `public/manifest.webmanifest` (static file) — name Ana Dépôt, `standalone`, scope/start_url `/`, theme `#0f4640` = `--color-brand-700`, background `#fbf9f6` = `--color-canvas` (a manifest cannot use CSS variables) |
| Icons | `public/icons/icon-{192,512,maskable-512}.png`, `public/apple-touch-icon.png`; and `public/favicon.ico`, generated from the brand mark (the depot door, `BrandMark`) by `node scripts/generate-pwa-icons.mjs` |
| Service worker (`/sw.js`) | `src/pwa/sw.js` (hand-written, ~200 lines) + `src/pwa/policy.js` (pure cache rules, unit-tested), assembled at BUILD time into `dist/sw.js` by `vite/plugins.ts` (a configuration header: version, asset origins). Serwist/Workbox are not used: they hide the rules; here every rule is readable in one file |
| Page side | `src/lib/pwa/{register,store,install}.ts`, `src/features/pwa/pwa-runtime.tsx` (mounted once in `app/layouts/locale-layout.tsx`) |
| Offline notice | `public/offline.{html,css,js}` — static, in the visitor's saved or browser language, `noindex` |
| Messages | `src/i18n/messages/{fr,ht}/pwa.ts` (Creole strings are unreviewed by a native speaker) |

## What the worker does, per class of request (`classify` in `policy.js`)
| Class | Examples | Strategy | Stored? |
|---|---|---|---|
| static | `/assets/**` (Vite's content-hashed JS/CSS/fonts) | cache-first | yes (`static`) |
| shell | `/offline` (= `public/offline.html`), `/offline.css`, `/offline.js` | cache-first, precached at install (install fails without them) | yes (`shell`) |
| page | `/`, `/products`, `/products/<slug>`, `/categories/<slug>`, `/cart`, `/search`, `/info/<slug>` (an allow-list) | network-first, 4 s timeout when a copy exists; a copy is used when the network fails and the page says "Données enregistrées" | yes (`pages`, max 40) |
| api (public catalog) | anonymous `GET` of the configured API origin (`VITE_API_BASE_URL`) on an allow-list of paths only: `/api/v1/products`, `/api/v1/products/search`, `/api/v1/products/<slug>`, `/api/v1/categories`, `/api/v1/categories/<slug>` (with their query: filters and pages) | network first (4 s timeout when a usable copy exists); a saved copy at most **24 h** old is used only when the network fails or is slow, marked as saved data, and revalidated in the background | yes (`api`, max 120, JSON 200 answers only) |
| image | product images from the configured asset hosts (`VITE_ASSET_ORIGINS`), `/sample`, `/icons` | stale-while-revalidate | yes (`images`, max 80, least recently stored dropped first, no time limit: an image says nothing about price or stock) |
| private-page | every other navigation: `/admin`, `/account`, `/auth`, `/reserve`, `/reservations` and any unknown page | network only; offline → the offline notice (HTTP 503), **never a saved copy** | never |
| bypass | **every other API request** (`/me`, `/admin/**`, `/reservations/**`, `/payments/**`, `/store/pickup`, `/store/policies`, uploads, …), any request to the API from another origin than the configured one, anything with `Authorization`, every non-GET, range requests, `/api/**` on the site origin (a static 404 there anyway), same-origin `fetch()`, the manifest, robots/sitemap, `/sw.js`, Supabase and any other origin | not intercepted at all | never |

Safe by default: a page is cacheable only if its path is on the allow-list; new routes are private until added on purpose.
Pages are saved from the shared, pre-rendered shell (it contains no personal data: the signed-in user's data is fetched client-side with the token, which the worker never sees as cacheable).

## Cache hygiene
- Caches are named `ana-<PWA_VERSION>-<kind>` (`PWA_VERSION` = a new value for every build, set by `vite/plugins.ts`, or pin it with the `PWA_VERSION` env var). On activation every `ana-*` cache of another version is deleted.
- **Updates are silent** (no banner, card, toast or button; the visitor never hears about versions). The new worker installs and **waits**, so an open page keeps the assets it was built with. `src/lib/pwa/update.ts` activates it (`SKIP_WAITING`) and reloads onto it **once**, only at a moment that cannot cost work (`update-policy.ts`, `busy.ts`):
  - safe moments: the person moves to another page, the tab goes to the background, or a visible tab has had no click/key for 5 min;
  - never while busy: a write (`POST/PUT/PATCH/DELETE`) is in flight, an image upload runs, a form field holds typed text, or a page declared unsaved changes (`useUnsavedChanges`, which also shows the browser's leave warning);
  - never on `/reserve`, `/reservations/**`, `/auth/**` (a reservation, a payment or a sign-in is a multi-step task), and not within 60 s of the previous automatic reload (stamp in `sessionStorage`: no reload loop; at most one reload per page load);
  - if another tab activated the new worker first, this tab learns it through `controllerchange` and reloads at its own next safe moment, never at once;
  - the very first worker taking control (first visit) is the install, not an update: no reload. The cart (`localStorage`) and everything the server holds are untouched by a reload; typed text is protected by the rules above rather than restored.
  - The browser hands over to a waiting worker once the old one is idle, so applying can lag by up to ~30 s after the safe moment; the request is repeated (bounded) meanwhile. Old caches (`ana-<old>-*`) are deleted when the new worker activates.
  The page also checks for a new worker when the tab becomes visible and hourly. Installation guidance (the install card) is a separate feature and unaffected.
- Session end (signed in → signed out: the sign-out button, an expired session, or signing out in another tab) deletes the `pages` and `api` caches, from the page and by message to the worker. Nothing private is stored by design; this is defence in depth. The hashed assets, images and offline notice are kept (nothing private in them).
- Never stored, by construction and by test (`src/pwa/policy.test.ts`, `e2e/pwa`): staff pages or data, account, auth callbacks/tokens, reservation creation or tracking (reference + phone), Supabase traffic, any request with `Authorization`, non-GET requests.

## Offline behaviour the customer sees
- A strip: "Vous êtes hors connexion — les prix et la disponibilité affichés peuvent ne pas être à jour" (or "Données enregistrées" when the shop itself did not answer and a saved copy is shown).
- The cart (stored on the device) opens as an **estimate**: "ce panier est une estimation… prix et disponibilité n'ont pas été actualisés ; ils seront vérifiés à l'envoi". The server re-prices every line at reservation time, as always.
- Reserving, tracking a reservation, signing in, the account and the administration are **not available offline**: the buttons are disabled with a reason, and navigating there shows the offline notice. Nothing is queued: the customer must reconnect and send it.
- Back online: the strip disappears and pages refetch on navigation.
- **Product and category pages visited before** (F5, 2026-12-08) open offline with their product data, categories and images, read from the saved catalog answers.
  Availability is then shown as **"Disponibilité non vérifiée (données enregistrées)"**, never as "Disponible"/"Peu de stock" (`useCatalogIsLive` in `lib/pwa/store.ts`):
  saved stock and prices are never presented as current; the server re-checks everything when the order is sent. Pickup and payment details are never saved
  (`/store/pickup`, `/payments/**` are bypassed), so an offline page cannot present pickup or online payment as available.

### Offline catalog policy (F5)
| | |
|---|---|
| What | anonymous public catalog reads of the configured API only (allow-list above, `CATALOG_PATH` in `src/pwa/policy.js`): product lists and searches, product details, the category list and category details. Never: staff, account, reservation, order, payment, pickup or upload answers; never a request with `Authorization`; never another origin |
| When stored | a real `200` JSON answer (`application/json`; never `problem+json`, an error, a redirect or an opaque answer), re-written with only its `Content-Type` and the time it was received (`x-ana-cached-at`) |
| Use | the API's answer is **always** preferred. A saved copy is served only when the network fails or does not answer within 4 s, and only if it is at most **24 h** old (`CATALOG_MAX_AGE_MS`; there is deliberately no "fresh" state). Older copies are never shown: the page shows its usual connection error instead |
| Revalidation | a network answer always replaces the saved copy (background `waitUntil` when the saved copy was served). A failed or slow request leaves the saved copy in place (it is not deleted on a network failure) |
| Bounds | 120 answers (`MAX_ENTRIES.api`), oldest stored dropped first; 80 images |
| Purge | sign-out (with saved pages); a new app version deletes every cache of the old one |
| First visit | answers the page already read before the worker took control are re-fetched anonymously (`credentials: "omit"`) and stored, so the first visit is readable offline too |
| Limits | only what was read before is available; search/filter combinations never read are not; stock, prices and the shop's pickup status are **not authoritative** offline and are labelled so; reserving, tracking and paying need a connection |

## Install guidance
`beforeinstallprompt` card on Android/desktop, "Add to Home Screen" hint on iPhone Safari (other iOS browsers cannot install). Never on the first visit, never while reserving/tracking/signing in/administrating, never when already installed, and after "Pas maintenant" not again for 60 days (`localStorage`).

## Security notes
- CSP allows `worker-src 'self'` and `manifest-src 'self'` (see `src/lib/security`). `/sw.js` is served `no-cache` with `Service-Worker-Allowed: /` and contains only the version and public origins.
- Service workers need a secure context: HTTPS in production (localhost/127.0.0.1 count as secure for testing). The worker is registered in production builds only (`import.meta.env.PROD`; the Vite dev server is unaffected).

## Verification
`npm test` (pure rules: `update-policy`, `busy`, `update` coordinator), `npm run e2e:pwa-update` (silent update in a real Chromium service worker; a proxy serves `/sw.js` under a new version to simulate a deployment, see the file header) and `npm run e2e:pwa` (production build, real Chromium, see `e2e/pwa/run.mjs`): manifest + icons, installability via CDP, registration, offline home/cart, offline product and category pages from the saved catalog (availability labelled "not checked"), the 24 h expiry (an aged copy is refused) and revalidation after reconnecting, offline notice for private pages, Cache Storage enumeration while signed in as staff, sign-out purge (including from another tab), install card gating, iPhone UA hint, Creole at 390 px, and — with `PWA_REBUILD_CMD`/`PWA_EXPECT_NEXT` — the v1 → v2 update with a real rebuild. The service worker caches only page shells, assets, images and the public catalog answers above; `src/pwa/policy.test.ts` pins every private API path to "bypass".
Not verified: a real deployment (Cloudflare Workers) updating a real open tab, installation on a physical phone, real Safari/iOS behaviour (hint only checked with an iPhone user agent), Firefox, a real flaky mobile network (Chromium offline emulation only), HTTPS deployment.

## Decisions for the owner
- Whether the shop should be browsable offline at all after sign-out (today sign-out clears saved pages and catalog answers).
- Offline catalog window: 24 h (restored from the pre-migration worker, which used the same limit); change `CATALOG_MAX_AGE_MS` if the owner wants another.
- Native Creole review of the `pwa.*` strings.
