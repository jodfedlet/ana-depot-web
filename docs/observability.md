# Observability and debugging (browser, Next.js server, API)

When the web app is connected to the API and **data fails to load**, start here. One id — the **correlation id** — follows a user action through every hop.

```
browser fetch ──X-Correlation-Id──▶ Spring Boot API   log: request correlationId=… method=… path=… status=… durationMs=… [code=…]
page request ─▶ proxy.ts mints/keeps x-correlation-id ─▶ Server Component ─▶ GET /api/v1/me (same id) ─▶ API log
                      └─ echoed in the page response header; the API echoes it in every response (and in the error body)
```

## Why Network may show a page or `_rsc` request instead of the upstream API
The browser intentionally calls the same-origin Next.js endpoint `/api/v1/**`; that route forwards to the Spring Boot API using runtime `API_BASE_URL`. Chrome shows the identifiable same-origin endpoint, HTTP method, status, response and correlation ID. It does not show a second upstream request: Next.js makes that request server-side.
The original browser failure was caused by requiring `NEXT_PUBLIC_API_BASE_URL` in the frontend build while the server-side admin gate used runtime `API_BASE_URL`. The browser bundle is no longer configured with or dependent on an API origin. The proxy and Server Components now share the runtime `API_BASE_URL` source of truth.
If the runtime API address is missing, the proxy logs `api_not_configured` and returns a structured `503`; customers receive only a localized safe message and a retry. Other diagnostics distinguish `network_error`, `timeout`, 401/403, 429, 5xx and invalid response formats.
Successful upstream response bodies pass through unchanged. For non-2xx responses, the proxy preserves the HTTP status, `Retry-After`, correlation ID, and allowlisted problem/field codes, but drops raw detail text, HTML error pages, stack traces, and other upstream body fields. Thus an upstream `503` remains `503`; transport failures become `502`, timeouts `504`, and missing/invalid runtime configuration is a proxy-generated `503`.

## Finding a request in Chrome DevTools
* **Network → filter `/api/v1`**. Browser calls appear as same-origin requests, with method, response status/body and `X-Correlation-Id`. In `next dev`, a safe `_op` query label makes similarly named endpoints distinguishable.
* **Console → filter `[ana:api]`**, or paste a correlation id. Lines: `[ana:api] api.request.server_error GET /api/v1/admin/reservations 500 12ms cid=…`.
* For upstream requests, search Next.js/Workers structured logs for `api.server.proxy.*` or `api.server.request.completed`; records include upstream URL, method, status, duration and correlation ID but never credentials or bodies. The same ID is sent to Spring Boot.
* The customer-facing error screen shows a localized message and, when available, only a safe **Référence**. Search frontend/Next and API logs using that correlation ID.

## Log events (`src/lib/observability/logger.ts`)
`warn`/`error` are always on; request lifecycle `debug`/`info` is enabled in development, with `NEXT_PUBLIC_API_DEBUG=true` (build), `ANA_DEBUG=1` (server) or `localStorage.setItem("ana.debug","1")` (browser, reload). Server API completion records (`api.server.*`) are always logged at info level.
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
| `api.server.proxy.*` | info / warn / error | upstream API request and response metadata from the Next.js server |
| `api.server.request.completed` | info | direct Server Component API calls, including upstream URL and correlation id |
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
