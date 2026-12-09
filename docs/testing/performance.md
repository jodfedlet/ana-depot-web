# Performance testing: k6 load baseline (optional tooling)

k6 is **optional tooling**, adopted separately from the mandatory regression (see [local-setup.md](local-setup.md) section 7). The mandatory performance checks
that always run are the concurrency invariants (`scripts/measure-concurrency.mjs`, suite `concurrency`) and the API search performance test (`api-search-perf`).

## What runs

`testing/performance/k6.mjs` (suite `k6-baseline`) prepares the run against the **local disposable stack only** and starts `testing/performance/baseline.js`
in the `grafana/k6:1.4.2` image (or a local `k6` binary). It refuses any non-loopback target. Before the load starts, it:
- signs in a staff user;
- creates a product with a large stock for the run.

After the run it retires that product. Retriable writes reuse their `Idempotency-Key` when they are retried once after a dropped connection.

Scenarios (open model: a fixed arrival rate, so the load does not slow down when the server does):

| Scenario | Requests | Rate (baseline) |
|---|---|---|
| browse | categories, catalog, product detail, search, pickup, payment options (anonymous) | `ANA_LOAD_RATE` req/s (default 20) |
| staff | `/me`, reservation list, product list, reports overview (bearer token) | rate / 5 |
| reserve | guest reservation (Idempotency-Key) → customer lookup → staff finds it → staff accepts it | 1 cycle/s |

Profiles (`ANA_LOAD_PROFILE`):
- `baseline` (default): the gate of the full regression.
- `spike`: browse ramps to 5× in 10 s and holds for 20 s.
- `soak`: the baseline rates for `ANA_LOAD_DURATION` (10m or more).

The other variables are `ANA_LOAD_RATE`, `ANA_LOAD_DURATION` (default `60s`) and `ANA_LOAD_OUT` (report folder).
They are not named `K6_*`, because k6 reads `K6_*` variables itself (for example `K6_DURATION` overrides the scenarios).

## Thresholds

For every scenario: p95 < 1000 ms, p99 < 2000 ms, errors < 1 %. A missed threshold fails the suite (exit 1).
If the image or k6 is missing, or the target is not local, the suite reports `NOT RUN` (exit 2) and is never counted as passed.
The rates are a baseline for one developer machine running the whole stack. They say nothing about production capacity, TLS or a mobile network.

Reports go to `artifacts/testing/<id>/performance/k6-baseline/`:
- `summary.json` (k6);
- `report.md`, which has per-operation rows: p95, p99 and errors for categories, products, product, search, pickup, me, admin-*, reserve, lookup, admin-find and accept.

Last measured locally on 2026-12-09:
- 1685 requests, 0 errors;
- p95 ≈ 12 ms, p99 ≈ 21 ms.

## Adoption and reintroduction into the regression

Until the optional tooling is adopted, `testing/suites.mjs` has **no** `k6-baseline`, `zap-baseline` or `zap-active` entry, so no command runs or skips them.
Adopting it adds:
- the scripts (`testing/performance`, `testing/security`);
- `k6-baseline` to `performance` + `full-regression`;
- `zap-baseline` to `security` + `full-regression`;
- `zap-active` to `security-active` and the `test:security:active` script;
- the k6/ZAP images in `npm run test:setup`;
- the k6 globals in `eslint.config.mjs`;
- the weekly `.github/workflows/security-performance.yml`.

After adoption, run `npm run test:setup`, then one `npm run test:full-regression`, and record the first measured k6 and ZAP results here and in [security.md](security.md).
