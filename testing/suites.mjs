/**
 * THE SUITE REGISTRY of the local test runner (testing/run.mjs). One entry per suite: what it runs, in which environment ("phase"), which groups (npm scripts) include it,
 * and where its evidence goes. docs/testing/architecture.md explains the phases; docs/testing/coverage-matrix.md maps journeys to these ids.
 *
 *   id        stable name (logs/<id>.log, summary rows)
 *   groups    the commands that run it: pr unit integration api contract e2e accessibility visual performance security smoke full-regression
 *   phase     the environment it needs (see PHASES in run.mjs): static, api, ci-build, stub, stub-oauth, unavailable, stack, stack-smtp, stack-mfa, stack-fake-stripe, stack-api-stub
 *   category  the artifact folder: browser api integration unit contract accessibility visual performance security
 *   cmd       argv (run from the web repository unless cwd says otherwise); a function receives the run context
 *   env       extra variables (function of the context)
 *   optional  a NOT RUN here (an external credential the machine does not have) is reported but does not fail the run
 *   needs     environment variables without which the suite is NOT RUN (never "passed")
 */
const pw = (ctx, projects, extra = []) => ["npx", "playwright", "test", ...projects.flatMap((p) => ["--project", p]), "--reporter=list,html,json", ...extra];
const browsers = (ctx, base) => (ctx.browsers.length ? ctx.browsers.map((b) => `${b}-desktop`) : base);
const pwEnv = (ctx, id, extra = {}) => ({
  PW_OUTPUT_DIR: ctx.dir(`browser/${id}/test-results`), PLAYWRIGHT_HTML_REPORT: ctx.dir(`browser/${id}/html`), PLAYWRIGHT_JSON_OUTPUT_NAME: ctx.dir(`browser/${id}/results.json`), ...extra,
});
const mvn = (ctx, args) => [ctx.mvnw, "-B", "-ntp", ...args];

export const SUITES = [
  // ------------------------------------------------------------------------------------------------ static (no server)
  { id: "web-typecheck", title: "TypeScript strict type check (app + tooling)", groups: ["pr", "unit", "full-regression"], phase: "static", category: "unit", cmd: () => ["npm", "run", "-s", "typecheck"] },
  { id: "web-lint", title: "ESLint (including jsx-a11y and react-hooks rules)", groups: ["pr", "unit", "full-regression"], phase: "static", category: "unit", cmd: () => ["npm", "run", "-s", "lint"] },
  { id: "web-unit", title: "Web unit and component tests (Vitest) with V8 coverage", groups: ["pr", "unit", "full-regression"], phase: "static", category: "unit",
    cmd: () => ["npx", "vitest", "run", "--coverage"], env: (ctx) => ({ VITEST_COVERAGE_DIR: ctx.dir("unit/web-coverage") }) },
  { id: "web-architecture", title: "Architecture rules: no Next.js, direct API origin only, no secrets in client config", groups: ["pr", "unit", "security", "full-regression"], phase: "static", category: "security", cmd: () => ["npm", "run", "-s", "check:architecture"] },

  // ------------------------------------------------------------------------------------------------ API (Maven; Testcontainers needs Docker)
  { id: "api-unit", title: "API unit tests (JUnit 5, Mockito, WireMock Stripe adapter; no container)", groups: ["unit"], phase: "api", category: "api",
    cmd: (ctx) => mvn(ctx, ["-Ptest-unit", "test", "jacoco:report"]), cwd: (ctx) => ctx.apiDir, collect: [["target/surefire-reports", "api/api-unit/surefire"], ["target/site/jacoco", "api/api-unit/jacoco"]] },
  { id: "api-integration", title: "API integration tests (Testcontainers PostgreSQL, MinIO, GreenMail, MockMvc, OpenAPI contract)", groups: ["integration"], phase: "api", category: "integration",
    cmd: (ctx) => mvn(ctx, ["-Ptest-integration", "test", "jacoco:report"]), cwd: (ctx) => ctx.apiDir, collect: [["target/surefire-reports", "integration/api-integration/surefire"], ["target/site/jacoco", "integration/api-integration/jacoco"], ["target/openapi", "contract/openapi"]] },
  { id: "api-verify", title: "API: every test (unit + integration) with JaCoCo coverage, and the jar the stack runs", groups: ["api", "full-regression"], phase: "api", category: "api",
    cmd: (ctx) => mvn(ctx, ["verify"]), cwd: (ctx) => ctx.apiDir, collect: [["target/surefire-reports", "api/api-verify/surefire"], ["target/site/jacoco", "api/api-verify/jacoco"], ["target/openapi", "contract/openapi"]] },
  { id: "api-search-perf", title: "API search performance on a generated catalog (PostgreSQL full-text, opt-in test)", groups: ["performance", "full-regression"], phase: "api", category: "performance",
    cmd: (ctx) => mvn(ctx, ["-Dtest=CatalogSearchPerformanceTest", "-Dsearch.perf=true", "-Dsurefire.failIfNoSpecifiedTests=false", "-Djacoco.skip=true", "test"]), cwd: (ctx) => ctx.apiDir,
    collect: [["target/surefire-reports", "performance/api-search-perf/surefire"]] },
  { id: "api-r2-real", title: "API storage against REAL Cloudflare R2 (needs dedicated R2 test credentials)", groups: ["integration", "full-regression"], phase: "api", category: "integration", optional: true,
    needs: ["R2_TEST_ENABLED", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"],
    cmd: (ctx) => mvn(ctx, ["-Dtest=R2RealIntegrationTest", "-Dsurefire.failIfNoSpecifiedTests=false", "-Djacoco.skip=true", "test"]), cwd: (ctx) => ctx.apiDir },
  { id: "coverage-gate", title: "Coverage gate: measured web (Vitest) and API (JaCoCo) coverage against the recorded floor", groups: ["full-regression"], phase: "api", category: "unit",
    cmd: (ctx) => ["node", "testing/coverage-gate.mjs", "--web", ctx.dir("unit/web-coverage/coverage-summary.json"), "--api", `${ctx.apiDir}/target/site/jacoco/jacoco.xml`, "--out", ctx.dir("summary/coverage.json")] },
  { id: "contract", title: "Client ↔ API contract: every client call and response field against the generated OpenAPI document", groups: ["api", "contract", "full-regression"], phase: "api", category: "contract",
    cmd: () => ["node", "testing/contract/check.mjs"], env: (ctx) => ({ CONTRACT_OUT: ctx.dir("contract/static"), API_URL: "", OPENAPI_FILE: `${ctx.apiDir}/target/openapi/openapi.json` }) },

  // ------------------------------------------------------------------------------------------------ CI-style build, no backend (Playwright stubs the API)
  { id: "bundle-secrets", title: "Built bundle holds no secret (service-role key, DB URL, R2/Stripe secret)", groups: ["pr", "security", "full-regression"], phase: "ci-build", category: "security", cmd: () => ["npm", "run", "-s", "check:bundle-secrets"] },
  { id: "static-host-smoke", title: "Static host smoke: routes, 404s, headers, CSP, _redirects/_headers applied", groups: ["pr", "smoke", "full-regression"], phase: "ci-build", category: "browser",
    cmd: (ctx) => ["node", "scripts/cf-smoke.mjs", ctx.ciWeb, "--api=https://api.ci.invalid"] },
  { id: "spa-chromium", title: "SPA browser specs (routing, SEO/PWA, pickup privacy, axe) on Chromium desktop and mobile, API stubbed", groups: ["pr", "e2e", "full-regression"], phase: "ci-build", category: "browser",
    cmd: (ctx) => pw(ctx, browsers(ctx, ["chromium-desktop", "chromium-mobile"])), env: (ctx) => pwEnv(ctx, "spa-chromium", { SPA_BASE_URL: ctx.ciWeb, E2E_API_ORIGIN: "https://api.ci.invalid" }) },
  { id: "smoke-routing", title: "Smoke: every locale route renders on Chromium (API stubbed)", groups: ["smoke"], phase: "ci-build", category: "browser",
    cmd: (ctx) => pw(ctx, ["chromium-desktop"], ["e2e/spa/routing.spec.ts"]), env: (ctx) => pwEnv(ctx, "smoke-routing", { SPA_BASE_URL: ctx.ciWeb, E2E_API_ORIGIN: "https://api.ci.invalid" }) },
  { id: "a11y-spa", title: "Accessibility (axe, WCAG 2.2 AA) of the SPA routes, desktop and mobile", groups: ["accessibility"], phase: "ci-build", category: "accessibility",
    cmd: (ctx) => pw(ctx, ["chromium-desktop", "chromium-mobile"], ["e2e/spa/a11y.spec.ts"]), env: (ctx) => pwEnv(ctx, "a11y-spa", { SPA_BASE_URL: ctx.ciWeb, E2E_API_ORIGIN: "https://api.ci.invalid" }) },
  { id: "visual", title: "Visual regression: version-controlled Chromium baselines of key screens (deterministic stubbed data)", groups: ["visual", "full-regression"], phase: "ci-build", category: "visual",
    cmd: (ctx) => pw(ctx, ["visual"], ctx.updateSnapshots ? ["--update-snapshots"] : []), env: (ctx) => pwEnv(ctx, "visual", { SPA_BASE_URL: ctx.ciWeb, E2E_API_ORIGIN: "https://api.ci.invalid" }) },

  // ------------------------------------------------------------------------------------------------ stub Supabase (states the real stack cannot produce on demand)
  { id: "auth-stub", title: "Auth UI against a stub Supabase: 429, network failure, fr/ht strings", groups: ["pr", "e2e", "full-regression"], phase: "stub", category: "browser", cmd: () => ["node", "e2e/stub-supabase/run.mjs"], env: (ctx) => ({ WEB_URL: ctx.web, SHOTS_DIR: ctx.dir("browser/auth-stub") }) },
  { id: "admin-entry", title: "Administration entry point (/admin): redirects, display gate, landing", groups: ["pr", "e2e", "full-regression"], phase: "stub", category: "browser", cmd: () => ["node", "e2e/stub-supabase/admin-entry.mjs"], env: (ctx) => ({ WEB_URL: ctx.web }) },
  { id: "oauth-list", title: "Social sign-in buttons follow the owner's allow-list and order", groups: ["pr", "e2e", "full-regression"], phase: "stub-oauth", category: "browser", cmd: () => ["node", "e2e/stub-supabase/oauth-env-list.mjs"], env: (ctx) => ({ WEB_URL: ctx.web, ENV_LIST: "github, nope ,Google" }) },
  { id: "auth-unavailable", title: "Missing Supabase configuration renders 'authentication unavailable' (no inputs)", groups: ["pr", "e2e", "full-regression"], phase: "unavailable", category: "browser", cmd: () => ["node", "e2e/unavailable/run.mjs"], env: (ctx) => ({ WEB_URL: ctx.web }) },

  // ------------------------------------------------------------------------------------------------ full local stack: local Supabase Auth + Mailpit, PostgreSQL, MinIO, the API jar, the production web build
  { id: "acceptance", title: "Chromium acceptance (8 suites: public surface, customer, cancellation, admin, roles, payment messaging, MonCash/NatCash, axe)", groups: ["e2e", "full-regression"], phase: "stack", category: "browser",
    cmd: () => ["node", "e2e/run-all.mjs"], env: (ctx) => ({ E2E_ARTIFACTS_DIR: ctx.dir("browser/acceptance") }), collect: [["e2e/report/chromium-acceptance.md", "browser/acceptance/chromium-acceptance.md"], ["e2e/report/chromium-acceptance.json", "browser/acceptance/chromium-acceptance.json"]], timeoutMin: 75 },
  { id: "oauth-callback", title: "Auth callback routing: real PKCE codes, next=, service worker, refresh, expired session", groups: ["e2e", "full-regression"], phase: "stack", category: "browser", cmd: () => ["node", "e2e/real-supabase/oauth-callback-routing.mjs"], env: (ctx) => ({ SHOTS_DIR: ctx.dir("browser/oauth-callback") }) },
  { id: "auth-real", title: "Real Supabase Auth: sign-up, verification, sign-in, persistence, sign-out", groups: ["e2e", "full-regression"], phase: "stack", category: "browser", cmd: () => ["node", "e2e/real-supabase/run.mjs"], env: (ctx) => ({ SHOTS_DIR: ctx.dir("browser/auth-real") }) },
  { id: "oauth", title: "OAuth/PKCE callback flows with real GoTrue codes", groups: ["e2e", "full-regression"], phase: "stack", category: "browser", cmd: () => ["node", "e2e/real-supabase/oauth-flows.mjs"], env: (ctx) => ({ SHOTS_DIR: ctx.dir("browser/oauth") }) },
  { id: "app-context", title: "Application context (/me) once per document, staff and customer", groups: ["e2e", "full-regression"], phase: "stack", category: "browser", cmd: () => ["node", "e2e/real-supabase/app-context.mjs"],
    env: (ctx) => ({ OWNER_EMAIL: ctx.env.STAFF_EMAIL, OWNER_PASSWORD: ctx.env.STAFF_PASSWORD, SHOTS_DIR: ctx.dir("browser/app-context") }) },
  { id: "full-stack", title: "Playwright full-stack journeys: customer, staff, authorization, storage (API + database checked)", groups: ["e2e", "full-regression"], phase: "stack", category: "browser",
    cmd: (ctx) => pw(ctx, ["full-stack"]), env: (ctx) => pwEnv(ctx, "full-stack", { E2E_FULL_STACK: "1", E2E_EVIDENCE_DIR: ctx.dir("browser/full-stack/evidence") }), timeoutMin: 30 },
  { id: "journeys", title: "Journeys on the framework (fixtures, page objects, factories): guest reservation per currency, price snapshot; UI + API + database", groups: ["e2e", "full-regression"], phase: "stack", category: "browser",
    cmd: (ctx) => pw(ctx, ctx.browsers.length ? ctx.browsers.map((b) => `journeys-${b}`) : ["journeys"]), env: (ctx) => pwEnv(ctx, "journeys", { PW_WORKERS: "2" }), timeoutMin: 20 },
  { id: "stripe-mocked", title: "Online payment UI (Stripe and API mocked by route handlers: web side only)", groups: ["e2e", "full-regression"], phase: "stack", category: "browser", cmd: () => ["node", "e2e/storefront/stripe.mjs"], env: (ctx) => ({ SHOTS_DIR: ctx.dir("browser/stripe-mocked") }) },
  { id: "pwa-update", title: "PWA silent update: never over a business operation, exactly one reload, loop guard", groups: ["e2e", "full-regression"], phase: "stack", category: "browser",
    cmd: () => ["node", "e2e/pwa/update.mjs"], env: (ctx) => ({ TARGET_URL: ctx.web, WEB_URL: "http://127.0.0.1:3198" }) },
  { id: "pwa", title: "PWA: manifest, installability, offline, cache isolation, sign-out purge", groups: ["e2e", "full-regression"], phase: "stack", category: "browser", cmd: () => ["node", "e2e/pwa/run.mjs"], env: (ctx) => ({ PWA_EXPECT_VERSION: "v1", E2E_ARTIFACTS_DIR: ctx.dir("browser/pwa") }) },
  { id: "observability", title: "Observability: correlation ids, diagnosable failures, bounded retries, no duplicate requests", groups: ["e2e", "full-regression"], phase: "stack", category: "browser",
    cmd: () => ["node", "e2e/observability/run.mjs"], env: (ctx) => ({ E2E_MODE: "prod", SHOTS_DIR: ctx.dir("browser/observability"), E2E_API_LOG: `${ctx.state}/api.log` }) },
  { id: "a11y-stack", title: "Accessibility (axe, WCAG 2.2 AA) of storefront, account, auth and admin pages with real data", groups: ["accessibility"], phase: "stack", category: "accessibility",
    cmd: () => ["node", "e2e/a11y/run.mjs"], env: (ctx) => ({ SHOTS_DIR: ctx.dir("accessibility/a11y-stack") }) },
  { id: "contract-live", title: "Contract, live: answers of the running API validated against the OpenAPI document", groups: ["contract", "full-regression"], phase: "stack", category: "contract",
    cmd: () => ["node", "testing/contract/check.mjs"], env: (ctx) => ({ CONTRACT_OUT: ctx.dir("contract/live"), OPENAPI_FILE: `${ctx.apiDir}/target/openapi/openapi.json` }) },
  { id: "public-surface", title: "Security regression of the public surface: headers, API exposure, hostile input, tracking", groups: ["security", "smoke"], phase: "stack", category: "security",
    cmd: () => ["node", "e2e/storefront/public-surface.mjs"], env: (ctx) => ({ E2E_PUBLIC_ONLY: "1", SHOTS_DIR: ctx.dir("security/public-surface") }) },
  { id: "zap-baseline", title: "OWASP ZAP baseline (passive) of the web app and the API", groups: ["security", "full-regression"], phase: "stack", category: "security",
    cmd: () => ["node", "testing/security/zap.mjs", "baseline"], env: (ctx) => ({ ZAP_OUT: ctx.dir("security/zap-baseline") }), timeoutMin: 30 },
  { id: "zap-active", title: "OWASP ZAP active scan of the LOCAL web app and API (opt-in: npm run test:security:active)", groups: ["security-active"], phase: "stack", category: "security",
    cmd: () => ["node", "testing/security/zap.mjs", "active"], env: (ctx) => ({ ZAP_OUT: ctx.dir("security/zap-active") }), timeoutMin: 90 },
  { id: "k6-baseline", title: "k6 baseline load of the critical APIs: p95/p99 and error-rate thresholds", groups: ["performance", "full-regression"], phase: "stack", category: "performance",
    cmd: () => ["node", "testing/performance/k6.mjs"], env: (ctx) => ({ ANA_LOAD_OUT: ctx.dir("performance/k6-baseline") }), timeoutMin: 20 },
  { id: "concurrency", title: "Concurrency invariants: no overselling, idempotent submits, no over-payment, read load", groups: ["performance", "full-regression"], phase: "stack", category: "performance",
    cmd: () => ["node", "scripts/measure-concurrency.mjs", "10"], env: (ctx) => ({ E2E_TARGET_CONFIRM: ctx.env.API_URL }), timeoutMin: 20 },

  // ------------------------------------------------------------------------------------------------ stack variants (the API restarted with other settings, then back)
  { id: "notifications", title: "Customer e-mails over real SMTP to a local Mailpit: retry, outage, dead letter", groups: ["e2e", "full-regression"], phase: "stack-smtp", category: "browser",
    cmd: () => ["node", "e2e/admin/notifications.mjs"], env: (ctx) => ({ NOTIF_MAIL_API_URL: "http://127.0.0.1:54326", NOTIF_MAIL_CONTAINER: "ana-e2e-mailpit", SHOTS_DIR: ctx.dir("browser/notifications") }), timeoutMin: 20 },
  { id: "team", title: "Team invitations and staff second factor (TOTP, recovery codes)", groups: ["e2e", "full-regression"], phase: "stack-mfa", category: "browser",
    cmd: () => ["node", "e2e/admin/team.mjs"], env: (ctx) => ({ SHOTS_DIR: ctx.dir("browser/team") }), timeoutMin: 20 },
  { id: "stripe-local-fake", title: "Online payment against the real API and a LOCAL FAKE Stripe (signed webhooks, ledger)", groups: ["e2e", "full-regression"], phase: "stack-fake-stripe", category: "browser",
    cmd: () => ["node", "e2e/storefront/stripe-real.mjs"], env: (ctx) => ({ FAKE_STRIPE_URL: "http://127.0.0.1:9199", SHOTS_DIR: ctx.dir("browser/stripe-local-fake") }), timeoutMin: 20 },
  { id: "auth-flows", title: "Auth flows (recovery, resend, Creole) against the real GoTrue and a stub API that records calls", groups: ["e2e", "full-regression"], phase: "stack-api-stub", category: "browser",
    cmd: () => ["node", "e2e/real-supabase/auth-flows.mjs"], env: (ctx) => ({ SHOTS_DIR: ctx.dir("browser/auth-flows") }) },
];
