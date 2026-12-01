# Observability and debugging (browser, Next.js server, API)

When the web app is connected to the API and **data fails to load**, start here. One id — the **correlation id** — follows a user action through every hop.

```
browser fetch ──X-Correlation-Id──▶ Spring Boot API   log: request correlationId=… method=… path=… status=… durationMs=… [code=…]
page request ─▶ proxy.ts mints/keeps x-correlation-id ─▶ Server Component ─▶ GET /api/v1/me (same id) ─▶ API log
                      └─ echoed in the page response header; the API echoes it in every response (and in the error body)
```

## Why "Impossible de charger cette page" appears while the page returned HTTP 200
A Next.js page/`_rsc` request succeeding only says the **web server** rendered. The data is loaded afterwards **by the browser**, straight from the API, so its failure is invisible in those requests.
The failure reproduced and fixed here: the server-side admin gate reads `API_BASE_URL || NEXT_PUBLIC_API_BASE_URL` at runtime, but the browser bundle only has `NEXT_PUBLIC_API_BASE_URL`, **inlined at build**.
Built without it, the gate passed (HTTP 200) and every browser call threw `api_not_configured` **before sending anything** (so the Network panel showed no API request at all) and the screen said "the shop is not connected".
Now: the gate shows *Configuration incomplète* for staff (`browser_api_missing`), the server logs `admin.config.browser_api_missing`, and the browser logs `api.config.missing_base_url` once, naming the cause.
Other causes show as their own code: `network_error` (API down, wrong URL, or this origin missing from `ANA_CORS_ALLOWED_ORIGINS` — the console says which), `timeout`, `401/403`, `5xx` + correlation id.

## Finding a request in Chrome DevTools
* **Network → filter `8080`** (your API origin) or `/api/v1`. Every call has the request header `X-Correlation-Id`; the response echoes it.
* In `next dev` every browser call is labelled `?_op=admin.reports.overview` (Chrome's *Name* column shows `overview?_op=admin.reports.overview`), so `reports/reservations` and the reservation list (`reservations?_op=admin.reservations`) are told apart. Production URLs are untouched.
* **Console → filter `[ana:api]`**, or paste a correlation id. Lines: `[ana:api] api.request.server_error GET /api/v1/admin/reservations 500 12ms cid=…`.
* On an error screen the page itself shows **Code** and **Référence** (= correlation id). Search the API log for `correlationId=<Référence>`.

## Log events (`src/lib/observability/logger.ts`)
`warn`/`error` are always on; `debug`/`info` only in development, with `NEXT_PUBLIC_API_DEBUG=true` (build), `ANA_DEBUG=1` (server) or `localStorage.setItem("ana.debug","1")` (browser, reload).
Browser: one console line + fields object. Server: one JSON line (`{"ts","level","scope","event","cid",…}`).

| event | level | meaning |
|---|---|---|
| `api.request.start` / `api.request.ok` | debug | lifecycle, with method, route (ids → `:id`), query **keys**, attempt, status, `durationMs`, `cid` |
| `api.request.slow` | warn | succeeded but ≥ 3 s |
| `api.request.retry` | warn | an idempotent GET is retried (max 2 retries, jittered backoff; same cid) |
| `api.request.timeout` / `api.request.network_error` | warn | no HTTP answer (10 s timeout / unreachable) |
| `api.auth.unauthenticated` / `api.auth.forbidden` | warn | 401 / 403 |
| `api.request.server_error` | error | ≥ 500 |
| `api.response.unexpected_format` | error | 2xx that is not JSON |
| `api.request.rejected` | info (warn for 429) | other 4xx |
| `api.config.missing_base_url` | error | browser has no API address (once) |
| `server.api.me_unreachable` / `me_refused` / `me_unexpected_format` | error / warn | the admin gate's `GET /api/v1/me` and WHY it failed |
Never logged: tokens, cookies, request/response bodies, query values, identifiers (reservation references, phones → `:id`), names, e-mails, payment data (the logger also drops such keys).

## Requests that are not sent
* **Prefetch.** Private/authenticated routes (`/admin`, `/account`, `/auth`, `/reservations`, `/payment`) are prefetched **on hover/focus/touch only** (`src/i18n/link.tsx`); catalog pages keep viewport prefetch. Measured on a production build: 126 → 33 `_rsc` requests in one session (login, dashboard, reservations, two menu clicks).
* **Coalescing** (`src/lib/api/coalesce.ts`, used by the staff client's GETs): identical GETs in flight at the same moment (the shell's counters and the page; React StrictMode's double mount) share one request. Nothing is cached after it settles, so Refresh/polling/navigation always hit the server.
* Polling (`signals`, staff alerts, every 60 s) pauses while the tab is hidden.

## Errors and retry
Message (fr/ht) by class: network, session expired (401 → sign in), forbidden (403, fail closed), server (5xx), plus Code/Référence. **Réessayer** re-runs the same request (new correlation id). GETs retry automatically at most twice on network/timeout/502/503/504; **writes are never retried by the client** (`useAction` allows one in flight; an uncertain outcome reuses the same `Idempotency-Key`).

## Dev indicator
`devIndicators: false` in `next.config.ts` removes the floating "N" of `next dev`. Compile/runtime errors still raise Next's error overlay (verified).

## Check it
`npm test` (logger, client lifecycle, coalescing, gate, `fetchMe`), then with the stack running: `E2E_MODE=dev|prod npm run e2e:observability` (variables in the header of `e2e/observability/run.mjs`; it refuses non-loopback targets). Backend: `RequestLoggingAndErrorContractTest`.
