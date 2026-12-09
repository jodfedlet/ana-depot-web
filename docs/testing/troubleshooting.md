# Troubleshooting the local test system

Start with `npm run test:validate` (what is missing, and the fix), then `npm run stack:status`, then the logs of the execution: `artifacts/testing/<id>/logs/`.

| Symptom | Cause | Fix |
|---|---|---|
| Exit 3, `MISSING port 3100 free` (or 8086, 55432, 59000, 3198, 4173, 54399…) | something else listens on a port the runner needs; the runner never kills what it did not start | `npm run stack:status`; if it is a previous stack, `npm run stack:down`; otherwise stop your own process |
| `another run holds the lock` | a run is in progress, or one was killed | wait; if no runner is alive (`.e2e-state/runner.lock.json` names its pid), delete that file |
| `Docker-compatible engine reachable` missing | the engine is stopped or `docker` is not on `PATH` | start Docker Engine / Colima / OrbStack / Podman; `docker info` must work in the same shell |
| API integration tests: `DatasourceProfileGuard` refuses host `172.17.0.1` | the Docker engine runs in a VM/container and Testcontainers picked the bridge address | `export TESTCONTAINERS_HOST_OVERRIDE=localhost` |
| `local Supabase could not be prepared` | Supabase CLI missing, too old, or its containers half-started | `supabase --version` (≥ 2.67); `supabase stop --workdir ../ana-depot-api/dev` then rerun; logs in `logs/local-supabase.log` |
| `the test store could not be seeded` | the API rejected a seed write, or the target guard refused a non-local or non-test target | `logs/seed.log`; a half-seeded store: `npm run stack:reset` |
| `the API jar did not build` | compilation error in `../ana-depot-api` | `logs/api-build.log`; a stale IDE class shows as "Unresolved compilation problem": delete `target/classes` and `target/test-classes` |
| A browser suite fails with 429 | rate limits of the API accumulated across suites | the runner truncates the rate-limit tables between stack suites; when running suites by hand, `npm run stack:reset` |
| `Playwright Chromium installed` missing | browsers not installed for this Playwright version | `npx playwright install chromium` (`--with-deps` on Linux) |
| Visual test fails on a machine that never failed before | baselines are per platform and font set (`-linux`) | look at the diff in `artifacts/testing/<id>/visual/`; never `--update-snapshots` to hide a real change; on another OS generate that platform's baselines in a separate, reviewed commit |
| Journeys are skipped with "missing: WEB_URL …" | run outside the runner without the stack variables | `npm run stack:up`, then `source .e2e-state/env.sh && source .e2e-state/local-supabase.env` |
| (optional tooling) ZAP / k6 suite `NOT RUN: image … not present` | scanner image not pulled | `npm run test:setup` (or `docker pull ghcr.io/zaproxy/zaproxy:stable grafana/k6:1.4.2`) |
| ZAP `NOT RUN: … must both be local stack addresses` | `WEB_URL`/`API_URL` are not loopback | by design: ZAP only scans the local stack |
| Contract check exits 2, `OpenAPI document missing` | the API suite has not produced `target/openapi/openapi.json` | `npm run test:api` (or `./mvnw -Dtest=OpenApiContractIntegrationTest verify` in the API repository) |
| Coverage gate `NOT MEASURED` | the run did not include `web-unit` or `api-verify` | run the full regression, or both suites in the same execution |
| Files written on the host are not seen (truncated config, old code) inside a container | slow bind-mount sync (VM file sharing) | rerun; prefer running the runner on the same filesystem as the repository |
| `EACCES` copying reports | reports written by a container user (ZAP) | the runner copies what it can and logs the rest; the files stay in the suite's folder |
| A check driven by `page.clock` counts too few requests (for example the payment-status polling) | one big `runFor` jump fires timers synchronously, but a request armed only AFTER an asynchronous answer arrives misses the jump (investigated 2026-12-09: the polling check counted 2–3 instead of 4, depending on load) | do not widen the assertion: `pauseAt`, then move the clock one scheduled step at a time and wait for each answer (and React's effects) before the next step, as `e2e/storefront/stripe.mjs` does |
| `pwa`: "navigation … is interrupted by another navigation to <the previous offline page>" | Chromium sometimes starts a second document for an offline-notice URL by itself, a few ms after the first committed (navigation log, 2026-12-09: no page script runs it, `navigator.onLine` stays false). A `goto` started in that window is interrupted | the suite waits for main-frame navigations to be quiet and checks the document the tab finally shows (its URL and its own 503). It never accepts a non-503 answer: a mutant serving the notice as 200 fails 7 checks |
| `contract` NOT RUN with `no OpenAPI document at …/ana-depot-api/…` while `API_DIR` points elsewhere | before 2026-12-09 the contract suites ignored `API_DIR` | fixed: the runner passes `OPENAPI_FILE` from `API_DIR` |
| The stack stays up after Ctrl-C | the runner was killed before its cleanup | `npm run stack:down` (stops only recorded processes and `ana-e2e-*` containers) |

## Getting evidence of a failure

* The summary names the failed suite and its log; the log ends with the failing assertion.
* Browser: `npx playwright show-report artifacts/testing/<id>/browser/<suite>/html`, then the trace of the failed test. `browser-evidence.json` lists console errors, page errors,
  failed requests and 5xx answers of the journey.
* API: `artifacts/testing/<id>/logs/api.log`; search for the `X-Correlation-Id` the browser sent (visible in the trace's network tab).
* Keep the stack to reproduce: `node testing/run.mjs full-regression --suite <id> --keep-stack`, then debug with `--headed`/`--debug` ([playwright.md](playwright.md)).
