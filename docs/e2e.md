# End-to-end tests (Chromium acceptance suite)

Written for developers and CI. One command runs everything: `npm run test:e2e:chromium`. It drives the real application in Chromium (Playwright), authenticates against the
**hosted Supabase project**, and exercises the real API on a dedicated local database. Nothing is mocked in the commerce workflows, and there is no fake identity provider.

## The routing, language and access gate

`npm run test:regression` is separate from the suite below and needs nothing hosted. It checks prerequisites, builds the API and the production site, starts local
Supabase Auth, PostgreSQL, object storage and the API, serves the build the way the hosts serve it (Render with its rules, Render without rules, Cloudflare static
assets) and runs `e2e/regression/` in Chromium: every storefront and admin address (direct, refresh, new tab, back, forward, trailing slash), the three languages,
former addresses, sign-in, sessions, the callback, and authorization in the screens and the API. Every test also fails on a console or page error, a CSP violation,
a failed or unexpected 4xx/5xx request, or an address that carries a language.

| Command | Target |
|---|---|
| `npm run test:regression` | the production build on the local stack |
| `npm run test:regression -- --target local-dev` | the Vite dev server on the local stack (not evidence for a release) |
| `npm run test:regression -- --target url --url https://… --api https://…` | a preview or deployed site (checks that need local data are reported as skipped) |

Evidence: `artifacts/regression/<id>/` (`summary.json`, JUnit, HTML report, screenshots and traces of failures). Exit status: 0 passed, 1 failed,
2 something was skipped (not verified), 3 prerequisites not met. To test a hosted site as an administrator or customer, give throwaway test accounts in
`STAFF_EMAIL`/`STAFF_PASSWORD` and `E2E_CUSTOMER_EMAIL`/`E2E_CUSTOMER_PASSWORD` (in the environment, never on the command line).

## What runs where (four environments, kept apart)

| Environment | What it is | Configured by |
|---|---|---|
| **Hosted Supabase Auth** | The hosted project the application uses: sign-up, e-mail verification, sign-in, session refresh, sign-out. Holds **identities only**. It must be a **dedicated test project** (or at least never one that holds real customers). | `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` (publishable), `E2E_HOSTED_SUPABASE_PROJECT`, `E2E_SUPABASE_DEDICATED_TEST_PROJECT=yes` |
| **Frontend under test** | A production build of this app, served on loopback, built with the hosted project's URL and publishable key. | `WEB_URL` |
| **API under test** | The built jar, verifying tokens issued by the hosted project, on loopback. | `API_URL`, `E2E_TARGET_CONFIRM` (must equal `API_URL`) |
| **Isolated test data** | A fresh PostgreSQL container behind that API (and MinIO standing in for object storage). **All business data lives here**; none reaches the hosted project. | created and removed by `e2e/stack/` |

No local Supabase, Supabase CLI or Supabase container is needed or used. Project URL and keys are never hardcoded: they come from the environment, or (URL and publishable key only) from the
web app's own `.env.local`.

## Preflight: what is configured, what is blocked

```bash
npm run e2e:preflight        # prints the environment (the project REF, URLs; never a secret) and exactly which scenario groups are blocked and by which variable
```
Exit 0 = the full acceptance run is possible, 3 = partial (the missing variables are listed), 2 = invalid configuration (a secret key where only the publishable key belongs, a bad address template...).

| Variable | Needed for |
|---|---|
| `WEB_URL`, `API_URL`, `E2E_TARGET_CONFIRM` | everything (written by `e2e/stack/up.sh`) |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | the hosted project (read from the environment or `.env.local`) |
| `E2E_HOSTED_SUPABASE_PROJECT=<ref>`, `E2E_SUPABASE_DEDICATED_TEST_PROJECT=yes` | **any suite that signs in or creates an identity.** You are declaring that this project may receive test identities. If it also serves real customers, do not set them: provide a dedicated test project. |
| `STAFF_EMAIL`, `STAFF_PASSWORD` | a **dedicated, already confirmed** staff identity of that project. The API's first administrator is that identity; seeding and every staff journey use it. |
| `E2E_SUPABASE_SECRET_KEY` | **server-side only**, in the runner: creates and removes dedicated test identities (a second customer, owner/manager/staff accounts) and assigns trusted roles. Never sent to a browser, never written to the report or `env.sh`. |
| `E2E_ASSET_BASE_URL` | the public base URL product images are served from (R2's public domain; the local stack's MinIO bucket, written by `e2e/stack/up.sh`). The image checks of `run.mjs` and `admin/run.mjs` fail with "not set" without it (they used to hard-code an old `:9000` MinIO port). |
| `E2E_LOOKUP_LIMIT` | the API's configured `reservation.lookup` rate limit (default 20; the local stack sets 200). The real-429 check requires the 429 within this many calls. |
| `E2E_INBOX_COMMAND`, `E2E_CUSTOMER_EMAIL_TEMPLATE` | real **registration with e-mail verification** through the sign-up UI. See below. |

A suite whose variables are missing is reported **BLOCKED** with the variable names, never as passed, and the run exits non-zero. The report says so in its first lines.

### The test inbox (e-mail verification)
The hosted project has e-mail confirmation **on**, so a real sign-up sends a real e-mail. The suite reads it through an operator-supplied command, so any mailbox works (a dedicated test
domain, a mail-testing service, a shared test mailbox with plus-addressing):

* `E2E_CUSTOMER_EMAIL_TEMPLATE`: the address pattern, with `{run}` (unique per run) and visibly a test address (it must contain `e2e`), for example `e2e+{run}@<your test domain>`. Real customers' addresses are never used.
* `E2E_INBOX_COMMAND`: an executable called as `<command> <address> <sinceEpochMs> <subjectFragment>`. It prints the verification link (a bare URL or `{"link":"..."}`) once the message exists, or exits non-zero (the suite retries for 40 s).

Without an inbox, registration-by-e-mail is reported **BLOCKED**. If the server-side key is available, the rest of the account journey still runs with a dedicated, pre-confirmed test
identity signed in through the **real sign-in UI**; registration itself is never counted as passed.

## Running

```bash
# 1. the hosted test project and its dedicated identities (secrets stay in your shell or CI secret store)
export E2E_HOSTED_SUPABASE_PROJECT=<ref> E2E_SUPABASE_DEDICATED_TEST_PROJECT=yes
export STAFF_EMAIL=... STAFF_PASSWORD=...  E2E_SUPABASE_SECRET_KEY=...            # dedicated test identities only
export E2E_INBOX_COMMAND=... E2E_CUSTOMER_EMAIL_TEMPLATE='e2e+{run}@...'

# 2. start the disposable stack, run everything, always tear the stack down
(cd ../ana-depot-api && ./mvnw -DskipTests package)   # the jar the stack runs
npm run test:e2e:chromium:stack

# or step by step
bash e2e/stack/up.sh && source "${E2E_STATE_DIR:-/tmp/ana-e2e}/env.sh" && npm run test:e2e:chromium ; bash e2e/stack/down.sh
```
`up.sh` needs Docker, Java 25 and Node 24. Without `STAFF_EMAIL` it starts a **surface-only** stack (no administrator): only the public-surface suite can run, and the report lists everything else as blocked.
Single suites: `npm run e2e:public` (no identity needed), `e2e:storefront`, `e2e:admin`, `e2e:roles`, `e2e:cancel`, `e2e:a11y` (each needs the variables above).

## The suites

| Suite | Needs | What it proves |
|---|---|---|
| `public-surface` | web + API only | Every public page in French and Haitian Creole (one `h1`, `lang`, no raw translation key, no horizontal overflow at 390 px), no broken internal link, legal/policy content (48-hour expiry, payment at pickup, no delivery, no MonCash/NatCash as accepted payment, no invented address), HTG/USD selector persistence, security headers and CORS, what the public API never exposes (stock counts, contact data, secrets, framework pages), SQL-injection and XSS inputs **asserted inert**, tracking protection (identical 404s, brute-force 429, spoofed `X-Forwarded-For`/`X-Real-IP` not bypassing the limit), keyboard order and labels, empty states, recovery when the API is unreachable |
| `customer-journey` | staff + (inbox or key) | Account (registration when an inbox exists), sign-in/out, profile and preferences, discovery, cart, mixed currency, reservation through the real API, tracking, ownership, acceptance → ready → collected with staff actions, inventory reserved/released/consumed, guest limits, idempotency, cancellation, expiry |
| `customer-cancellation` | staff | Cancellation rules and stock release |
| `admin-management` | staff | Access, dashboard, categories, products with HTG+USD prices and images (MinIO), inventory, reservation operations, customers, store settings |
| `role-matrix` | staff + key | Owner / manager / staff / customer / anonymous, UI and API, role changes taking effect on the next request |
| `payment-messaging`, `accessibility` | staff | Pay-at-pickup wording in every payment state; axe WCAG 2.2 AA scans |

## Artifacts and the report

* `e2e/report/chromium-acceptance.md` (+ `.json`): environment, totals, per-journey verdicts (customer purchase, admin management, role matrix, security regression, accessibility), per-suite table, failures, blocked scenarios and what each needs, skips, and the list of what this run does **not** cover. Computed from what the suites recorded in that run.
* On failure: a full-page screenshot per failing check (`e2e/artifacts/failures/`), a Playwright trace per browser context (`e2e/artifacts/traces/*.zip`; open with `npx playwright show-trace <file>`), and each suite's log (`e2e/artifacts/logs/`).
* The run is **accepted** only when nothing failed, nothing was skipped and nothing was blocked.
* Counts are Chromium **checks** (assertions); one suite makes many.

## Safety rules the tooling enforces

* The API and web URLs must be loopback and named explicitly; `E2E_TARGET_CONFIRM` must equal `API_URL`; the API must identify itself as a never-configured or seeded test store (`scripts/e2e-target-guard.mjs`).
* The hosted project is used only when named and declared a dedicated test project. A secret key in `SUPABASE_PUBLIC_KEY` or in any `VITE_*` variable is refused. The privileged key stays in the runner process.
### Fully local variant (no hosted project): Supabase CLI + Mailpit
**One command (developer machine and CI):** `npm run test:full-regression` (`e2e/stack/full-regression.sh`) does steps 1–6 below: local Supabase and a throwaway staff identity (`e2e/stack/local-supabase.sh`), the stack, the acceptance run, the auth suites, the full-stack spec, then teardown. CI: `.github/workflows/full-regression.yml`.

Used for the Vite migration acceptance (`docs/migration/report.md`) when no hosted test project was available. Everything is on loopback and holds only test data.

1. **Supabase CLI stack** (needs Docker; ≥ 6 CPU / 8 GB for Supabase + Postgres + MinIO + API + Chromium):
   `supabase start --workdir ../ana-depot-api/dev -x realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta,storage-api`
   (API `http://127.0.0.1:54321`, Mailpit `http://127.0.0.1:54324`). If the config names a signing-key file that does not exist, create it with `supabase gen signing-key` first
   (`../ana-depot-api/docs/local-supabase.md`).
2. **Identities**: create the staff identity with the local secret key (Auth admin API, `email_confirm: true`, `app_metadata.roles = ["admin"]`), address `…@ana-depot.test`.
   Keep the local secret key in a mode-600 file in the runner, never in `.env*` or a `VITE_*` variable.
3. **Environment** (in addition to the stack's `env.sh`):
   `SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_PUBLIC_KEY=<local publishable key> E2E_HOSTED_SUPABASE_PROJECT=local-cli E2E_SUPABASE_DEDICATED_TEST_PROJECT=yes`
   `STAFF_EMAIL STAFF_PASSWORD E2E_SUPABASE_SECRET_KEY` (local values), `E2E_INBOX_COMMAND="node e2e/stack/mailpit-inbox.mjs" E2E_CUSTOMER_EMAIL_TEMPLATE='e2e+{run}@ana-depot.test'`.
   `npm run e2e:preflight` must report every capability READY.
4. `WEB_PORT=3100 bash e2e/stack/up.sh` (Postgres :55432, MinIO :59000, API :8086, wrangler dev :3100). For the crawler-view SEO checks build with `PRERENDER_CATALOG=required`
   so a catalog-less build fails instead of silently skipping product pages.
5. Run `npm run test:e2e:chromium`, the auth suites (`e2e:real`, `e2e:auth-flows`, `e2e:oauth`, `e2e:app-context`), and the full-stack browser spec:
   `E2E_FULL_STACK=1 WEB_URL=http://127.0.0.1:3100 npx playwright test --project=full-stack` (`e2e/spa/full-stack.spec.ts`: customer journey, staff lifecycle, rejection,
   customer-vs-admin authorization against the API, image upload through presigned URLs; every outcome is read back from the API). `E2E_EVIDENCE_DIR=<dir>` saves screenshots.
6. Clear rate limits between suites: `truncate rate_limit_counters` on the stack database.

What this variant does **not** prove: hosted-project settings (SMTP, key rotation, redirect allow-list, dashboard role edits), real OAuth providers, R2 itself (MinIO speaks the same
presigned-URL protocol), Cloudflare's edge (wrangler dev runs the same static-assets engine locally), TLS/HSTS.

* After the run, the runner deletes the identities created **during that run** (addresses ending `@example.test`, or starting with the test-address template's prefix), never the staff account.
* Rate-limit counters of the isolated database are cleared between suites (the suites test the limits themselves).

## Known limits

* **Hosted webhook delivery cannot be exercised from here:** the hosted project cannot call an API running on loopback. The API's webhook endpoint is tested by direct authenticated requests; the trigger and Vault setup of `ana-depot-api/docs/supabase/ana-role-sync.sql` and real delivery need a reachable staging API.
* The API's own customer e-mails are captured as files (mail mode `log`), not sent. Real SMTP delivery, R2, Stripe (disabled), TLS/HSTS and a production-like proxy are outside this suite.
* The older `e2e:real`, `e2e:auth-flows`, `e2e:oauth`, `e2e:app-context` suites target a *local* Supabase stack with Mailpit on purpose (they test auth wiring in isolation); they are not part of the acceptance run. `e2e:stub*` suites use a stub for unauthenticated UI states only.

## Scenario coverage: what has a Chromium test, and what does not yet

> **Superseded (2026-12-08):** the current journey inventory, coverage matrix and gaps are in [testing/strategy.md](testing/strategy.md). The table below is kept as the record of the hosted-project period; several rows are out of date (the suites now run on the fully local stack: 816/816; the hold period is 3 days).

Status as of the last change to this file. "Runs" means it executed and passed in the acceptance run on the final code; the rows below are **not** that for anything that needs the hosted identities.

| Area | State |
|---|---|
| Public pages in fr/ht, legal content, headers/CORS, public API exposure, SQL-injection and XSS inputs (query strings, tracking form), tracking protection, spoofed forwarding headers, keyboard order, labels, empty states, API-unreachable recovery | **Runs** (`public-surface`, 180 checks, passing) |
| Customer account, profile, discovery, cart, reservation lifecycle with staff actions, inventory, idempotency, cancellation; admin catalog/inventory/reservations/customers/settings; role matrix via invitations; payment messaging; axe scans | Existing suites (`customer-journey`, `customer-cancellation`, `admin-management`, `role-matrix`, `payment-messaging`, `accessibility`). **Blocked** until the hosted identities are configured; they were written and last run against an earlier setup, so their result against the current code is **unknown** |
| Image upload: valid, replace, delete, unsupported type, oversize, malformed, EXIF/GPS stripped, unauthorized upload/delete | The API has integration tests (`ImageIoSanitizerTest`, `UploadLifecycleIntegrationTest`). **No Chromium test** for rejection or metadata stripping yet |
| Guest limits in the browser (5 units per line, 2 pending reservations per phone), expiry after 48 hours and the customer-visible "expired" state, duplicate product lines | Covered by API tests; browser coverage of the 2-pending-per-phone rule and of expiry is **missing** |
| XSS payloads stored in product descriptions and in customer input, then rendered in the storefront and the admin | **Missing** (only reflected inputs are tested) |
| Identity-managed team members labelled on the Team page and refused by the API; revoked token; user_metadata self-grant; webhook secret cases; stale token after a newer grant, using **real hosted tokens** | Covered by API tests with locally signed tokens. **No Chromium or hosted-token test yet**; needs `E2E_SUPABASE_SECRET_KEY` to assign `app_metadata.roles` on dedicated identities |
| Launch-readiness checklist (admin) and store configuration changes reflected in the storefront and the reservation flow | Unit-tested (`launch-readiness.test.ts`); **no Chromium test** for the checklist |
| Registration with real e-mail verification | Written (`customer-journey`); needs the test inbox |

These are not skipped to make a run green: the report lists the blocked suites, and a missing test shows up here, not as a pass. They should be written **together with a run against the hosted test project**, so that each one is verified when it is added.

