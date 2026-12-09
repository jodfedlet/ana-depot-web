# Local setup: run the complete regression on your machine

Everything runs locally. No hosted service, no production data, no CI. The steps below take a new machine to a full regression run.

## 1. Prerequisites

| Tool | Version | Used by |
|---|---|---|
| Node.js | 24 or newer | the runner, the web app, Playwright |
| Java (JDK) | 25 | the API build and its tests (`JAVA_HOME` set) |
| A Docker-compatible engine | Docker Engine, Colima, OrbStack, Rancher Desktop, Podman with the `docker` CLI, or Docker Desktop | Testcontainers, the stack's PostgreSQL/MinIO/Mailpit, the Supabase CLI, k6 and ZAP images |
| Supabase CLI | 2.67 or newer (`supabase` on `PATH`, or `SUPABASE_BIN=/path/to/supabase`) | local Supabase Auth (GoTrue) and its Mailpit |
| python3, curl, bash | any recent | the stack scripts and the seed |

Clone both repositories side by side (or set `API_DIR`):

```
<parent>/ana-depot-web
<parent>/ana-depot-api
```

## 2. Install and validate

```bash
cd ana-depot-web
npm ci
npm run test:setup       # npm deps if missing, Playwright Chromium, the API jar, the container images (postgres, minio; k6 and zap with the optional tooling); then validates
npm run test:validate    # prerequisites of every phase, nothing started; lists what is MISSING and how to fix it
```

Firefox and WebKit are optional: `node testing/run.mjs setup --browser firefox,webkit`.

## 3. Run

```bash
npm run test:full-regression   # every mandatory suite: static, API, contract, coverage gate, browser (stubbed and real stack), visual, concurrency (+ ZAP baseline and k6 once the optional tooling is adopted, section 7)
```

The command validates prerequisites, builds the API jar and the web builds it needs, starts the disposable infrastructure with health checks, seeds data through the API, runs
every suite in a fixed order of phases, collects reports, writes the summary, tears the infrastructure down, and exits 0 (passed), 1 (failed), 2 (a suite could not run) or
3 (prerequisites missing). It takes about 1 h 30 on a laptop; the longest parts are the API suite (~8 min) and the Chromium acceptance (~35 min).

Groups (each one starts only what it needs):

| Command | Content |
|---|---|
| `npm test` | Vitest only (fast loop while coding) |
| `npm run test:pr` | what a pull request needs without the API: typecheck, lint, Vitest, architecture, CI build + smoke, SPA Chromium, stub-Supabase suites |
| `npm run test:unit` | web typecheck, lint, Vitest with coverage, architecture; API unit tests |
| `npm run test:integration` | API integration tests (Testcontainers), real R2 (optional) |
| `npm run test:api` | API: every test with JaCoCo, plus the client ↔ API contract check |
| `npm run test:contract` | the OpenAPI document and the client contract check, then the live check against a running API |
| `npm run test:e2e` | every browser suite (stubbed and real stack) |
| `npm run test:accessibility` | axe on the SPA routes (stubbed) and on the real stack (storefront, account, auth, admin) |
| `npm run test:visual` | screenshot comparison against the committed baselines |
| `npm run test:smoke` | static host smoke, routing smoke, public-surface security regression |
| `npm run test:security` | architecture rules, bundle secrets, public-surface (+ ZAP **passive** baseline: optional tooling) |
| `npm run test:security:active` | ZAP **active** scan of the local stack (opt-in; exists only with the optional tooling) |
| `npm run test:performance` | concurrency invariants, API search performance (+ k6 baseline: optional tooling) |
| `npm run test:report [id]` | print the summary of an execution (default: the latest) |
| `npm run test:list` | every suite, its phase and its groups |

Options: `--suite id[,id]` (only these suites of the group), `--browser firefox,webkit` (adds those projects where a suite supports them), `--update-snapshots` (visual),
`--keep-stack` (leave the stack up after the run, to debug), `--id <execution-id>`.

```bash
node testing/run.mjs full-regression --suite journeys,acceptance    # two suites with the stack they need
node testing/run.mjs e2e --suite spa-chromium --browser firefox,webkit
```

## 4. Infrastructure on its own

```bash
npm run stack:up       # disposable stack; prints the URLs. Then: source .e2e-state/env.sh && source .e2e-state/local-supabase.env
npm run stack:status   # ports, API health, lock
npm run stack:logs -- api       # api | web | supabase
npm run stack:reset    # down then up (fresh database and storage)
npm run stack:down     # stops only what the runner started
npm run test:clean     # deletes old artifacts/testing executions (keeps the 5 newest and any in progress)
```

With the stack up you can run one suite directly, for example `npx playwright test --project=journeys` (after sourcing the env files) or `npm run e2e:admin`.

## 5. Reading results

* Terminal: one line per suite (PASS / FAIL / NOT RUN, duration, counts), then the verdict.
* `artifacts/testing/<id>/summary/summary.md` and `summary.json` (machine-readable: suites, counts, durations, git commit and branch of both repositories, environment).
* Per-suite evidence under `artifacts/testing/<id>/<category>/<suite>/`; logs in `logs/`.
* Playwright: `npx playwright show-report artifacts/testing/<id>/browser/<suite>/html`, traces with `npx playwright show-trace <trace.zip>`.

## 6. What is never touched

The runner uses fixed loopback ports and named containers (`ana-e2e-*`). It refuses to start when a port is busy and never kills a process it did not start. It never connects to a
hosted database, a hosted Supabase project or R2 unless you explicitly configure the optional real-R2 suite with dedicated test credentials (see [api.md](api.md)). Secrets are
generated per run; `.e2e-state/` and `artifacts/` are git-ignored.

Problems: [troubleshooting.md](troubleshooting.md).

## 7. Optional suites: OWASP ZAP and k6

The DAST scans and the load baseline are **optional tooling**, adopted separately from the mandatory regression: `testing/security/` (ZAP), `testing/performance/` (k6),
the weekly workflow `.github/workflows/security-performance.yml`, the k6 globals in `eslint.config.mjs`, and these entries of `testing/suites.mjs`:

| Suite | Groups once adopted | Needs |
|---|---|---|
| `zap-baseline` | `security`, `full-regression` | `ghcr.io/zaproxy/zaproxy:stable` |
| `zap-active` | `security-active` (`npm run test:security:active`) | same |
| `k6-baseline` | `performance`, `full-regression` | `grafana/k6:1.4.2` or a local `k6` |

Before adoption these suites are **not registered at all**: no command lists, runs or skips them, and `npm run test:full-regression` passes without them. They are never
"skipped because a script is missing": a registered suite whose script is missing fails (exit 1). Adoption = apply the optional tooling change as one unit (scripts, suite entries,
images in `test:setup`, the `test:security:active` script, the workflow), then `npm run test:setup` and one `npm run test:full-regression` to record the first ZAP and k6
results. Details: [security.md](security.md) (ZAP policy, accepted alerts) and [performance.md](performance.md) (k6 scenarios, profiles, thresholds).
