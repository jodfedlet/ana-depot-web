# Storefront browser suite (local stack)

> **Start with [`docs/e2e.md`](../../docs/e2e.md)**: the supported setup uses the **hosted Supabase test project** (no local Supabase), a one-command runner (`npm run test:e2e:chromium`) and a computed report. This README keeps the details of this suite.

Drives the **built** storefront in a real Chromium against the **real Spring Boot API** on a dedicated database, the **hosted Supabase Auth test project** and an
S3-compatible store (**MinIO** standing in for Cloudflare R2). It is **not** a test of real R2.
It must never be pointed at production data (it creates identities, reservations, payments and stock adjustments).

## Safety: these scripts write data, so they only run against a dedicated local test target
The seed and every browser suite that creates data call `scripts/e2e-target-guard.mjs` first and **refuse to run** unless ALL hold: `API_URL`, `SUPABASE_URL` and `WEB_URL` are set explicitly (there are no default ports any more);
`E2E_TARGET_CONFIRM` equals `API_URL` exactly (you name the service you mean); every host is loopback (a dedicated remote test box needs `E2E_ALLOW_NON_LOOPBACK=1`, and a hosted-looking name is refused regardless);
and the API's public pickup answer identifies a test store: never configured (a fresh dedicated database) or carrying the seed's own name ("Magasin de vérification (données de test)").
A developer's database, a real shop or a service that does not answer is refused before anything is written. Example:
`export API_URL=http://127.0.0.1:8086 E2E_TARGET_CONFIRM=http://127.0.0.1:8086 WEB_URL=http://127.0.0.1:3106 SUPABASE_URL=https://<ref>.supabase.co E2E_HOSTED_SUPABASE_PROJECT=<ref> E2E_SUPABASE_DEDICATED_TEST_PROJECT=yes` (the hosted project is accepted only when named and declared a dedicated test project; `bash e2e/stack/up.sh` sets all of this up). Unit tests: `src/lib/e2e-target-guard.test.ts`.

## Prerequisites
1. A dedicated, confirmed **staff** identity in the hosted test project, whose Supabase `app_metadata.roles` contains `"admin"` (the API synchronizes it into the staff table on sign-in; `e2e/stack/up.sh` checks it from `STAFF_EMAIL` / `STAFF_PASSWORD`).
2. API running with:
   - `ANA_CORS_ALLOWED_ORIGINS=http://127.0.0.1:3100` (the direct browser origin),
   - a published terms version (configured with `ANA_TERMS_VERSION` or Store settings); the storefront reads it from the API at runtime,
   - R2 variables pointing at MinIO with a public bucket (so seeded product images are real objects),
   - higher rate limits for `reservation.submit` and `reservation.lookup` (the suite makes dozens of reservations/lookups from one address; the defaults are 10 and 20 per 10 minutes).
3. Web built with the local Supabase URL/public key and the local API origin as a public build variable:
   `VITE_SUPABASE_URL=<local-supabase-url> VITE_SUPABASE_PUBLISHABLE_KEY=<local-publishable-key> VITE_ALLOW_LOOPBACK_HTTP_API=true VITE_API_BASE_URL=http://127.0.0.1:8086 npm run build && npm run serve:e2e`.
4. Seed (once): `python3 e2e/storefront/seed.py` (needs `SUPABASE_PUBLIC_KEY`, `STAFF_EMAIL`, `STAFF_PASSWORD`).

## Run
```bash
export SUPABASE_PUBLIC_KEY=<publishable key> STAFF_EMAIL=... STAFF_PASSWORD=...
export E2E_SUPABASE_SECRET_KEY=...   # optional, enables the cross-customer isolation checks (creates a second user)
# the real-429 section at the end exhausts the lookup budget; clear `ana_depot.rate_limit_counters` before re-running within 10 minutes
npm run e2e:storefront
```
Screenshots go to `SHOTS_DIR` (default `e2e/storefront/screenshots`, git-ignored). The suite restores its own baseline stock at the start.

## Online payment (`npm run e2e:stripe`)
`e2e/storefront/stripe.mjs` needs only a running web build (`WEB_URL`, default `http://127.0.0.1:3105`) and no credentials. Every check is **MOCKED**: the API and the Stripe-hosted page are replaced by Playwright
route handlers. It is not evidence about the real backend or about Stripe. It includes real waits (about 90 s in total) because the polling schedule is real.

`npm run e2e:stripe-real` (`stripe-real.mjs`) runs the online-payment journeys against the REAL API and a LOCAL FAKE Stripe (`../ana-depot-api/dev/fake-stripe.mjs`): guest reservation and pay-at-pickup with no card fields,
hosted page, signed webhooks (success, delayed, failed, expired, duplicate replay), the ledger, reports, HTG refusal, and the staff screens. Env: `WEB_URL`, `API_URL`, `FAKE_STRIPE_URL` (default `http://127.0.0.1:9199`), the
staff variables above; the web build needs `VITE_CHECKOUT_TEST_ORIGIN=<fake origin>` and the API's Stripe return URL must be `WEB_URL`. Scratch database only. It is NOT a test of real Stripe.

## Online store journeys (`delivery-journeys.mjs`)
Delivery and pickup orders paid by card (LOCAL FAKE Stripe), cash on delivery and cash at pickup; an address outside every zone; a disabled method; a failed card payment; staff creating a zone and moving orders to delivered or collected; desktop and phone screenshots.
Needs a **fresh** stack (it creates the zone): `e2e/stack/up.sh` with `VITE_CHECKOUT_TEST_ORIGIN=http://127.0.0.1:9199`, `seed.py`, the fake Stripe and its settings in `$E2E_STATE_DIR/api.override.env` (as the `stack-fake-stripe` phase of `testing/run.mjs` does), then `node e2e/storefront/delivery-journeys.mjs`. It is not wired into `testing/run.mjs` yet, and it is NOT a test of real Stripe.
