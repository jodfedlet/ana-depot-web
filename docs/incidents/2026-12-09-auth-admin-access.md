# Incident 2026-12-09 — authentication and administration access on dev.anadepot.com (P0)

> **Superseded.** This first investigation changed no application code and its fix list assumes `/fr` and `/ht` addresses. The correction that followed, with the
> current status, is [2026-12-09-admin-access.md](2026-12-09-admin-access.md). The hosting root cause below still stands.

Reported: customer e-mail/password works; administrator e-mail/password fails; Google sign-in fails for everyone; `/ht/auth/callback?code=…&next=%2Fadmin` and
`/fr/admin` show the localized 404 page; `/fr/account` works.

**Status: root cause found and confirmed. The application, Supabase PKCE flow and API authorization are correct (verified end to end locally). The fix is a hosting
configuration change that needs the owner (not done here: no deployment, DNS or custom-domain change). Real Google sign-in on the hosted site is NOT verified.**

## A. Static hosting and routing — ROOT CAUSE

Evidence (read-only requests, 2026-12-09):

| Check | Result |
|---|---|
| Who serves `dev.anadepot.com` | **Render** (response header `rndr-id`, behind Render's Cloudflare edge: `server: cloudflare`); not the `ana-depot-web-spa-dev` Worker |
| `/`, `/fr`, `/ht`, `/fr/products`, `/fr/info/contact` | 200: these exist as prerendered **files** in the build |
| `/fr/auth/login`, `/ht/auth/login`, `/fr|ht/auth/callback`, `/fr|ht/account`, `/fr|ht/admin`, `/fr|ht/admin/dashboard`, `/fr/cart` | **404** (Render serves `404.html`: the localized not-found page) |
| `/_redirects`, `/_headers` | **200, downloadable as files**: the host does not apply them |
| Security headers on pages | none of the CSP / X-Frame-Options / Referrer-Policy from `_headers` |
| The deployed `_redirects` | correct: `/fr/auth/callback / 200`, `/fr/admin / 200`, … (generated from the route table) |
| `npm run smoke:hosted -- https://dev.anadepot.com --api=<dev API>` | **exit 1**, 16/65 checks pass and 49 fail (every non-file route 404, no app shell, no CSP, frameable). Logs: `artifacts/incident-auth/dev-cf-smoke.log`, `dev-cf-smoke-2.log` |

Render only serves files. Every application route that is not a prerendered public page is a 404 on a **full page load**: a typed or bookmarked URL, a refresh, a
link from an e-mail, and every **redirect back from Supabase**. Navigation inside the already-loaded app works, which is why `/fr/account` (reached from the home page)
works. This is the same mismatch recorded on 2026-12-08 (`docs/migration/report.md` §0.7): it has not been corrected.

## B. Customer Google OAuth / D. Administrator Google OAuth

The hosted Supabase project reports `google: true` (public `/auth/v1/settings`). The flow: login page → Supabase `/authorize` (PKCE, S256) → Google → Supabase →
**`https://dev.anadepot.com/<locale>/auth/callback?code=…&next=…` (full page load) → Render 404**. The callback route never runs, so the code is never exchanged and no
session is created. Root cause = A, for customers and administrators alike. Nothing indicates a Supabase or Google misconfiguration (the provider redirected back to the
allowed callback URL, as the screenshot shows), but the remaining legs are **unverified** until the host is fixed: see "Still to verify".

## C. Administrator e-mail/password

The sign-in form navigates inside the app (`router.push(next)`), so the sign-in itself can succeed; the administration then fails on every full page load of an admin
URL: opening `/fr/admin` directly (the reported screenshot), any refresh, the footer/`?next=/admin` flow after a reload, and `recheckAccess()`'s `location.assign('/<locale>/admin')`
after a refused call. Root cause = A. Locally, on a host that applies `_redirects`, staff e-mail/password sign-in reaches the dashboard in fr and ht, survives refresh and
direct navigation, and signs out (`e2e/journeys/auth-access.spec.ts`).

The hosted staff account itself could not be tested (no hosted staff credentials are used by these tests, by design). Whether the account on the hosted project is staff
is a data question for the owner (below), not a code defect.

## E. Staff identity mapping and backend authorization

* The API decides staff by `staff_members.user_id = token sub` (primary-key lookup per request). Token claims (`role`, `app_metadata`, `user_metadata`) never grant access;
  administrators listed in `app_metadata.roles` are synchronized into `staff_members` when they call `/api/v1/me` (`IdentityRoleSync`). No automatic promotion.
* **Google and staff:** a Google sign-in reaches the administration only if Supabase links the Google identity to the **same** Supabase user as the staff account (same `sub`).
  Supabase links automatically when the e-mail matches a user whose e-mail is confirmed; otherwise it creates a **second user**, which correctly gets **no** administration
  ("Accès refusé"). This is the intended rule and is not changed.
* Dev API, direct HTTP (2026-12-09): no token → 401 and a forged token → 401 on `/me`, `/admin/reservations`, `/admin/products`; public catalog 200; CORS allows
  `https://dev.anadepot.com` only. Customer and staff tokens on the hosted API were not tested (no hosted credentials used).
* Locally (real GoTrue + real API): customer `/me` → `staff=false, permissions=[]`; staff `/me` → `staff=true` with permissions; staff reads 200; customer reads and writes on
  `/admin/**` → 403; anonymous and forged → 401. Per-role permissions: `AdminAccessMatrixIntegrationTest` (every endpoint × role) and the `roles` browser suite.

## Client authentication state (section 7)

Explicit states exist and are unit-tested: app context `loading | guest | unauthorized | unavailable | suspended | ready`, mapped by `adminGateState` to
`loading | login | expired | unavailable | mfa | forbidden | allowed`. While Supabase or `/me` is unresolved the gate shows `loading`; it never redirects to the
not-found page (the 404 seen in the incident is the **host's** `404.html`, served before any JavaScript runs). No code defect was found here, so no code was changed.

## Fix required (owner action; not performed)

One of:

1. **Intended architecture (recommended):** serve `dev.anadepot.com` from the `ana-depot-web-spa-dev` Worker (static assets applies `_redirects`/`_headers`), following
   [../deployment.md](../deployment.md) sections 4–6 and the runbook [2026-12-09-preview-and-identity-runbook.md](2026-12-09-preview-and-identity-runbook.md): deploy and verify on the `workers.dev` URL, then move the custom domain from the Render site to the Worker, then run
   `npm run smoke:hosted -- https://dev.anadepot.com --api=https://ana-depot-api-671ab563217a.herokuapp.com` (must exit 0).
2. **Keep Render temporarily:** add Render *Rewrite* rules equivalent to `_redirects` (each route → `/index.html`, 200) and the `_headers` as Render headers. Render does not
   read these files; a catch-all `/* → /index.html` would turn unknown pages into soft 404s and is not equivalent.

Supabase (hosted): Authentication → URL configuration must list `https://dev.anadepot.com/fr/auth/callback` and `/ht/auth/callback` (the screenshot shows the redirect is
accepted). Authentication → Users: the administrator's e-mail must be ONE user with both identities (email, google) and `app_metadata.roles` containing `admin`, or an
active `staff_members` row for that user id.

## Regression gates added

| Gate | Fails when | Where |
|---|---|---|
| `e2e/journeys/auth-access.spec.ts` (9 tests, runs in every full regression) | an auth/admin route is not the app shell with CSP on direct load (fr, ht); unknown pages are soft 404s; staff e-mail sign-in does not reach the dashboard or loses it on refresh/direct navigation (fr, ht); staff API calls lack the bearer token or go through the web origin; a customer sees administration content or sends admin requests; the API answers anonymous/forged/customer staff calls with anything but 401/401/403 or staff reads with anything but 200; the service worker changes any of it | real stack |
| Negative control | the same route test run against a plain static server (no `_redirects`, like Render) **fails** (`/fr/auth/login` expected 200, received 404) | verified 2026-12-09 |
| `npm run smoke:hosted` + `.github/workflows/hosted-smoke.yml` | the deployed dev site answers 404/no shell/no CSP on any route (read-only, every 6 h and on demand) | currently **fails** on dev, as it should |
| `npm run e2e:hosted:google` (`e2e/hosted/google-oauth.mjs`) | owner-run, headed: real Google sign-in on the deployed site; checks host 200 on callback, code exchange, session, `/me` direct to the API with a bearer token, staff/customer outcome | prepared; **not run** (needs the owner's Google account and the fixed host) |
| Existing: `oauth-callback` (27), `oauth` (21), `auth-real` (59), `app-context`, `admin-entry`, `roles`, `full-stack` | real PKCE codes with `next=/admin` through the callback (fr, ht, worker in control, refresh), expired session, sign-up/verification, role matrix | passed 2026-12-09 |

## Still to verify (after the host is fixed)

* Customer Google sign-in on the hosted site (`EXPECT=customer`), fr and ht.
* Administrator Google sign-in on the hosted site (`EXPECT=staff`), fr and ht — also confirms identity linking on the hosted project.
* Administrator e-mail/password on the hosted site with the real staff account (refresh on `/admin/dashboard`).
* `npm run smoke:hosted` exit 0 on `dev.anadepot.com`.

## Full regression (local, 2026-12-09)

`npm run test:full-regression` (execution `20261209T181208Z-9638`): 30 passed, 5 failed, 1 not run. All authentication suites passed (oauth-callback 27, auth-real 59,
oauth 21, app-context 34, auth-flows 45, admin-entry 123, auth-stub 24, oauth-list 8, auth-unavailable 13, journeys 9 incl. the new auth-access gate, full-stack 5,
acceptance 816 incl. roles). The five failures were test-side defects, fixed and re-run green (`20261209T190709Z-a01d`, suites journeys, stripe-mocked, zap-baseline, notifications, team: 5/5):

* `stripe-mocked`: the mock did not answer the tracking page's `manual-payment/status` call (added with the real API's "no manual payment" answer);
* `zap-baseline`: ZAP's proxy port collided under host networking (each scan now takes a free port);
* `notifications`: the runner configured another sender than the documented `no-reply@ana-depot.test`; the "accepted" e-mail subject is "Commande … confirmée" since API `bfd4ae4`;
* `team`: an order-vocabulary sweep (`3375fa0`) had replaced the INVITATION label "Acceptée" by "Confirmée" in the test (one check failed, the other became vacuous); restored.

Resolved after the owner's decision D2 (2026-12-09: one reservation = exactly one currency, HTG or USD; the `be01961` rule stays authoritative):
- `stripe-local-fake` now reserves USD only (paid online, and part cash + part card) and HTG only (no online payment). It also proves that a mixed cart is blocked
  in the browser (the submit stays disabled, no request) and refused by the API (422 `mixed_currency`).
- The mocked suite and the unit fixtures model single-currency reservations.
- `CLAUDE.md` (web, API), `AGENTS.md` and `docs/domain.md` state the rule.

`stripe-mocked` "gentle polling schedule" was intermittent. Cause: a test synchronization issue, not an application defect. One 21 s clock jump raced the
asynchronous answers, because the next poll is armed only after the previous answer. The test now walks the schedule step by step on a paused clock, and asserts each
delay exactly, with 400 ms answers. A mutant with a 1 s first delay is caught; the old range assertion accepted it. See `docs/testing/troubleshooting.md`.

`pwa` "offline: tracking shows the offline notice" was intermittent. Cause: a test synchronization issue with a browser behavior, not an application defect.
A navigation log showed that Chromium sometimes starts a second document for an offline-notice URL by itself, a few ms after the first one committed. No page script
does it (`navigator.onLine` stays false, no `online` event). A `goto` started in that window is interrupted. The suite now checks the document the tab finally shows.
Results: 4/4 runs passed after the fix; a mutant serving the notice as 200 fails 7 checks.

`contract` reported NOT RUN when the API repository was not the web repository's sibling: the contract suites ignored `API_DIR`. Fixed in `testing/suites.mjs`.

`api-r2-real`: NOT RUN (no R2 test credentials).
