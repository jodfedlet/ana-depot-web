# Browser automation (Playwright, Chromium first)

## Two kinds of browser suites

| Kind | Where | Runner | Backend |
|---|---|---|---|
| `@playwright/test` projects | `e2e/spa`, `e2e/journeys`, `e2e/visual` | `playwright.config.ts` (one central config) | stubbed by route handlers (`e2e/spa`, `e2e/visual`) or the real local stack (`journeys`, `full-stack`) |
| Node acceptance runners on `playwright-core` | `e2e/storefront`, `e2e/admin`, `e2e/a11y`, `e2e/real-supabase`, `e2e/pwa`, `e2e/observability`, `e2e/stub-supabase` | `node <suite>.mjs` (reports section by section, `e2e/report/*.md`) | the real local stack or a stub Supabase |

New journeys are written on the framework (`e2e/journeys`). The acceptance runners stay because they hold 816 verified checks; they now use the same condition-based waits
(`e2e/support/wait.mjs`) and they are migrated to the framework journey by journey, the old check kept until the new one passed against the same stack.

## Projects (`playwright.config.ts`)

| Project | Browser | Content |
|---|---|---|
| `chromium-desktop`, `chromium-mobile` | Chromium 1280 / Pixel-class 390 | `e2e/spa` (stubbed API) |
| `firefox-desktop`, `webkit-desktop` | optional | `e2e/spa` on Firefox / WebKit (`--browser firefox,webkit`) |
| `journeys`, `journeys-firefox`, `journeys-webkit` | Chromium (others optional) | `e2e/journeys` on the real stack; `fullyParallel`, service workers blocked so every request is observable |
| `full-stack`, `real-dev-api` | Chromium | `e2e/spa/full-stack.spec.ts` on the real stack; `real-dev-api` is read-only against a URL you configure |
| `visual` | Chromium, timezone America/Port-au-Prince, reduced motion | `e2e/visual` |

Workers: `PW_WORKERS` (default 1; the runner uses 2 for journeys). Retries: `PW_RETRIES`, **default 0**. A retry is a diagnosis tool, never a way to pass: when you set it,
a test that passes on retry is reported "flaky" in the Playwright report and the runner's summary, and must be fixed. Trace: `retain-on-failure`; screenshot and video: on failure.

## The framework (`e2e/framework`)

| File | What it gives a test |
|---|---|
| `env.ts` | the stack configuration from the environment; `notReady()` lists what is missing; a loopback guard refuses any non-local API, web or Supabase URL |
| `api.ts` | `signInPassword` (Supabase password grant on the local GoTrue), `api()` (typed JSON calls with the bearer token and correlation id), `staffSession()` |
| `db.ts` | `query(sql, params)`: **read-only** (SELECT only) checks of the disposable PostgreSQL through `docker exec … psql`, with psql variables (no string interpolation) |
| `factories.ts` | `catalogFactory(staff)`: a unique category and product (prices per currency, stock) per test, created through the admin API, retired (INACTIVE) after the test; `guestPhone()` |
| `pages/storefront.ts` | page objects: `ProductPage`, `CartPage`, `ReservePage`, `TrackingPage` (role- and label-based locators, fr/ht aware) |
| `fixtures.ts` | `staff` (worker scope), `catalog` (with cleanup), `pages`, and the automatic `evidence` fixture: console errors, page errors, failed requests and 5xx answers are attached on failure, and a page error or a 5xx **fails** the test |

Rules the framework enforces or assumes:

* **Deterministic, isolated data.** Each test creates what it needs with unique names (`e2e-<run>-<uid>`) and never relies on another test's data or on global counts. Tests are
  independent and safe in parallel.
* **No fixed sleeps.** Wait for a condition: web-first assertions (`expect(locator).toHaveText`), `expect.poll`, `page.waitForResponse`, and for the Node runners
  `until()/settle()/domQuiet()` in `e2e/support/wait.mjs`. The ~475 fixed waits of the acceptance suites were replaced; the remaining timers are polling intervals of a condition
  loop (`e2e/pwa/run.mjs` service-worker activation, the runner's `waitFor`).
* **UI, API and database.** A journey checks what the user sees, what the API answers (re-read, not the response the UI consumed), and the persisted rows (`db.ts`).
* **The displayed price is never authoritative**: journeys compare the persisted reservation lines with the catalog prices the staff set.
* `requireStack()` at the top of a journey file skips it with the list of missing variables when no stack is configured; the runner always provides one, so in a runner
  execution a skip is impossible and would be reported.

Example:

```ts
import { test, expect, requireStack } from "../framework/fixtures";
requireStack();
test("guest reserves in USD", async ({ page, catalog, pages, staff }) => {
  const item = await catalog.product({ prices: [{ currency: "USD", retail: "9.50" }], stock: 10 });
  await pages.product.open(item.slug);
  // … UI steps, then API and database checks
});
```

## Debugging

```bash
npm run stack:up && source .e2e-state/env.sh && source .e2e-state/local-supabase.env
npx playwright test --project=journeys --headed                 # watch it
npx playwright test --project=journeys --debug -g "price"       # inspector, step by step
npx playwright test --project=journeys --ui                     # UI mode (time travel, locators)
PW_RETRIES=2 npx playwright test --project=journeys --repeat-each=5   # hunt flakiness (reported, never hidden)
npx playwright show-trace artifacts/testing/<id>/browser/journeys/results/<test>/trace.zip
E2E_HEADED=1 E2E_SLOWMO=250 npm run e2e:admin                          # a Node acceptance runner, visible
```

Failure evidence of a runner execution: `artifacts/testing/<id>/browser/<suite>/` (HTML report, traces, screenshots, video, `browser-evidence.json`), and the API and web logs
in `logs/`. Correlate a failed request with the API log by its `X-Correlation-Id` (`docs/observability.md`).

## Visual baselines

`e2e/visual/visual.spec.ts` renders seven key screens with deterministic data (the stubbed catalog of `src/lib/api/fixtures.ts`, a fixed clock, animations off, caret hidden) and
compares them with the committed PNGs in `e2e/visual/__screenshots__/` (`maxDiffPixelRatio` 0.002). Baselines are per platform (`-linux`); they were generated in a Linux container
with the Playwright Chromium build. To accept an intended change: `npm run test:visual -- --update-snapshots`, review every changed PNG in the diff, commit them with the change.
A baseline is never regenerated to make a failure go away without looking at the diff.
