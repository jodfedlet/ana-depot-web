# Testing architecture

One local runner owns every test: `testing/run.mjs`, driven by the suite registry `testing/suites.mjs`. Every npm `test:*` script calls it, and GitHub Actions only call those
npm scripts (`.github/workflows/*.yml`). Nothing in the testing system depends on CI: a developer machine with a Docker-compatible engine runs everything.

```
npm run test:<group>  ─►  testing/run.mjs <group>
                           │ 1. prerequisites (only those the selected suites need)       exit 3 if missing, nothing started
                           │ 2. phases in fixed order, each: set up → run its suites → tear down
                           │      static            no server (typecheck, lint, Vitest, architecture rules)
                           │      api               Maven: JUnit 5 + Mockito + WireMock + Testcontainers (PostgreSQL, MinIO, GreenMail), JaCoCo, OpenAPI
                           │      ci-build          production build with placeholder public config, served by wrangler (Cloudflare static assets) on :4173
                           │      stub              build against a stub Supabase/API (:54399), served on :3100
                           │      stub-oauth        same, with an owner OAuth allow-list baked into the build
                           │      unavailable       build WITHOUT Supabase config (the "authentication unavailable" state)
                           │      stack             the disposable real stack (below)
                           │      stack-smtp        stack + API restarted with SMTP to a local Mailpit container
                           │      stack-mfa         stack + API restarted with ANA_STAFF_REQUIRE_MFA=true
                           │      stack-fake-stripe stack + API restarted against a LOCAL fake Stripe (signed webhooks)
                           │      stack-api-stub    real GoTrue + a stub API that records calls (auth flows)
                           │ 3. evidence copied into artifacts/testing/<execution-id>/…
                           └ 4. summary (terminal, summary.md, summary.json), exit 0 / 1 / 2 / 3
```

## The disposable stack

`e2e/stack/local-supabase.sh` → `e2e/stack/up.sh` → suites → `e2e/stack/down.sh`.

| Component | How | Port (127.0.0.1) | Isolation |
|---|---|---|---|
| Supabase Auth (GoTrue) + Mailpit | Supabase CLI local stack (`../ana-depot-api/dev/supabase`) | 54321 (API), 54324 (mail) | its own project id; a throwaway staff identity per run |
| PostgreSQL 17 | container `ana-e2e-pg` | 55432 | named container, removed by `down.sh`; never a shared dev DB |
| MinIO (S3 protocol, stands in for R2) | container `ana-e2e-minio` | 59000 | named container |
| Spring Boot API | the jar from `../ana-depot-api/target` (built when sources are newer), profile `local` | 8086 | process tree recorded in `.e2e-state` |
| Web | production build on `wrangler dev` (the Cloudflare static-assets runtime, `_redirects`/`_headers` applied) | 3100 | process tree recorded |
| PWA proxy | `e2e/pwa` update proxy | 3198 | process tree recorded |
| Mailpit (SMTP phase) | container `ana-e2e-mailpit` | 54325 / 54326 | named container |
| Fake Stripe | `../ana-depot-api/dev/fake-stripe.mjs` | 9199 | process tree recorded |

Seed data is created through the API by `e2e/storefront/seed.py` (and by the journey factories for their own data), never by writing tables directly. Rate-limit tables are
truncated between stack suites (the only direct database write the runner does, on the disposable database only).

**Never destroys unrelated resources.** `down.sh` stops only the process trees whose pids it recorded and the containers it named (`ana-e2e-*`); it reports a busy port but never kills
by port. `clean` deletes only `artifacts/testing/<id>` folders, keeps the newest N and any run holding the lock. The stack state (`.e2e-state/`) lives outside the artifacts.

## Artifacts and reports

```
artifacts/testing/<YYYYMMDDTHHMMSSZ-xxxx>/
  browser/        Playwright HTML reports, traces, screenshots, videos (on failure), acceptance report
  api/            Surefire/Failsafe reports, JaCoCo report, OpenAPI document
  integration/    integration-test reports
  unit/           Vitest coverage (json-summary, lcov, html)
  contract/       contract.md / contract.json
  accessibility/  axe results
  visual/         visual diffs (on failure)
  performance/    concurrency report (+ k6 summary.json + report.md: optional tooling)
  security/       public-surface results (+ ZAP html/json + report.md + findings.json: optional tooling)
  logs/           one log per suite and per service (api, web, supabase, builds)
  summary/        summary.md (human), summary.json (machine), coverage-gate.json
artifacts/testing/latest      the id of the last execution
```

One execution never writes into another's folder; reports stay after the stack is torn down. `npm run test:report [id]` prints a summary again.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | every selected suite passed |
| 1 | at least one suite failed |
| 2 | nothing failed, but a suite could not run (missing credential, service or tool): it is reported **NOT RUN**, never passed |
| 3 | prerequisites missing; nothing was started |

Optional suites (`optional: true`, for example `api-r2-real` without R2 test credentials) are reported **NOT RUN (optional)** and do not change the exit code; the summary
still lists them so nobody reads them as verified.

## Layers

| Layer | Tools | Where |
|---|---|---|
| Web unit / component | Vitest (node + jsdom), Testing Library, V8 coverage | `src/**/*.test.ts(x)` |
| Web static rules | ESLint (jsx-a11y, react-hooks), tsc strict, `scripts/check-architecture.mjs`, bundle secret scan | `scripts/` |
| API unit | JUnit 5, Mockito (collaborators only), WireMock (Stripe HTTP) | `../ana-depot-api/src/test` (non-`*IntegrationTest`) |
| API integration | Spring Boot test, MockMvc with the real security chain, Testcontainers PostgreSQL / MinIO, GreenMail | `*IntegrationTest` |
| Contract | springdoc OpenAPI generated by a test; `testing/contract/check.mjs` validates every client call and DTO | [api.md](api.md) |
| Browser, stubbed API | `@playwright/test` projects `chromium-desktop`/`chromium-mobile` (+ Firefox/WebKit optional) | `e2e/spa` |
| Browser, real stack | `@playwright/test` journeys (framework: fixtures, page objects, factories, DB checks) and the Node acceptance runners on `playwright-core` | `e2e/journeys`, `e2e/storefront`, `e2e/admin`, `e2e/real-supabase`, `e2e/pwa`, `e2e/observability` |
| Accessibility | axe-core (WCAG 2.0/2.1/2.2 A/AA tags) | `e2e/spa/a11y.spec.ts`, `e2e/a11y` |
| Visual | `toHaveScreenshot`, version-controlled baselines | `e2e/visual` |
| Performance | concurrency invariants, API search performance; k6 is optional tooling ([local-setup.md](local-setup.md) section 7) | `scripts/perf-*`, `scripts/measure-concurrency.mjs` (+ `testing/performance`) |
| Security | access-matrix tests, public-surface suite, bundle scan, `npm audit`; OWASP ZAP passive/active is optional tooling | `e2e/storefront/public-surface.mjs`, `scripts/` (+ `testing/security`) |
