# Observability and debugging

The browser sends every Spring Boot business request directly to the configured API origin. The site is static files with no server code, so all API activity appears as direct cross-origin requests in Chrome DevTools.

```
Browser ── HTTPS + X-Correlation-Id ──▶ Spring Boot API ──▶ API log
  └── localized safe error and correlation reference, when a request fails
```

## Finding a request in Chrome DevTools

1. Open **Network**, filter by `/api/v1`, and inspect the request URL, method, status, response and `X-Correlation-Id`. Confirm the URL origin is the configured Spring Boot API, not the storefront.
2. In development, the API client adds a safe `?_op=...` label to distinguish endpoints that share a final path segment. Production URLs are unchanged.
3. Filter **Console** by `[ana:api]` or search for the correlation ID. Development logs include endpoint, method, status, duration and correlation ID. Failures are logged in production; successful request lifecycle detail is opt-in with `VITE_API_DEBUG=true` at build time or `localStorage.setItem("ana.debug","1")` in the browser.
4. Search the Spring Boot API logs with that correlation ID. The API accepts `X-Correlation-Id`, includes the ID in its response header and logs, and CORS exposes the response header to the browser.

The browser logger never records access tokens, cookies, request or response bodies, query values, customer data or payment details. Endpoint IDs are normalized to `:id`. A browser transport failure can indicate connectivity, CSP or CORS; the console warning names only the endpoint path and origin.

## Request architecture and errors

`VITE_API_BASE_URL` is the only frontend API origin and is inlined during the build. CSP `connect-src` permits that exact origin. The Spring API must allow the exact storefront origin in `ANA_CORS_ALLOWED_ORIGINS` and allow `Authorization` and `X-Correlation-Id`.

There is no `/api/v1/**` proxy, server-side Spring request, or API cache: on the site's origin `/api/**` is a static 404. The service worker bypasses all API requests, including anonymous catalog GETs, so it cannot hide current failures or stale API responses.

The client distinguishes configuration, network, timeout, 401, 403, 429, 5xx and unexpected response format errors. UI messages are localized and safe; internal codes and raw server details stay in diagnostics. Retry re-runs the operation. Idempotent GETs retry a bounded number of times on transport/availability failures; writes are never automatically retried and reuse their idempotency key only for an explicitly uncertain outcome.

## Structured browser events

`src/lib/observability/logger.ts` emits browser console records as a summary plus structured fields.

| Event | Level | Meaning |
|---|---|---|
| `api.request.start` / `api.request.ok` | debug | Endpoint, method, attempt, status, duration and correlation ID |
| `api.request.slow` | warn | Successful request took at least 3 seconds |
| `api.request.retry` | warn | Bounded retry for an idempotent GET; correlation ID is retained |
| `api.request.timeout` / `api.request.network_error` | warn | No HTTP response |
| `api.auth.unauthenticated` / `api.auth.forbidden` | warn | API returned 401 / 403 |
| `api.request.server_error` | error | API returned 5xx |
| `api.response.unexpected_format` | error | 2xx response could not be parsed as JSON |
| `api.request.rejected` | info (warn for 429) | Other 4xx responses |
| `api.config.public_base_url_unavailable` | error | Build-time API origin is missing or invalid |

There is no web server to log: the static host only serves files (Cloudflare request analytics). Supabase calls (sign-in, session refresh, the auth callback exchange, the public auth settings) also go directly from the browser to the Supabase project; they are not business API requests.

## Error reports

`report.ts` fixes what a report contains; `sentry.ts` sends exactly that to Sentry when the build has `VITE_SENTRY_DSN`. The SDK's own collectors are off: no page address with its query, no clicks, no console output, no sessions, no traces and no source maps (the minified location is not sent either: the class, code, path and correlation id find the cause). There is no product analytics.

## Request optimization

- No prefetch: the SPA has no server render, `Link` ignores `prefetch` (`src/i18n/link.tsx`) and a route's code chunk loads when the visitor navigates. Hovering a link starts no request (verified by `e2e/observability` section 7).
- Staff GET coalescing (`src/lib/api/coalesce.ts`) shares identical in-flight reads. Nothing is retained after completion; polling still pauses while the tab is hidden.
- `appContext` shares one `/api/v1/me` browser request per signed-in user and refreshes it only when stale or explicitly requested. Spring Boot still authorizes each operation.
- The Dashboard currently loads 20 ready-for-pickup reservations and filters unpaid reservations in the browser. A backend filter is a follow-up optimization; do not broaden the request without it.

## Tests

Run `npm test` for API client lifecycle, correlation IDs, error mapping, coalescing and client-side authorization state. `npm run e2e:observability` validates browser Network requests against local environments; it does not inspect hosted Workers or API logs.
