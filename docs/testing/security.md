# Security testing

Security is verified at several layers, all runnable locally. Nothing here scans a hosted or production environment: the scanners refuse any non-loopback target.

| Area | Automated check | Where |
|---|---|---|
| Authentication | forged, expired, wrong-issuer, wrong-audience JWTs rejected; invalid bearer never treated as guest; real GoTrue sign-in, OAuth PKCE, MFA | API SecurityIntegrationTest, SupabaseJwksConfiguration; auth-real, oauth, oauth-callback, team |
| Authorization, broken access control | every staff endpoint × role (deny by default); customer 403 / anonymous 401 on every staff call; the UI gate is display only | API AdminAccessMatrixIntegrationTest; full-stack "authorization"; roles; admin-entry |
| IDOR | reservation lookup and payments: identical 404 for unknown reference and wrong phone/owner | API ReservationLookupApi, OnlinePayment; public-surface §8 |
| Session management | Supabase cookie session (never Web Storage), sign-out purges cached pages, expired session handling | auth-real, pwa §E, oauth-callback; U lib/auth/cookie-options |
| CSRF | the API is a bearer-token API (no ambient cookie credential), CORS allows only the configured origin | API CorsIntegrationTest; U lib/security/form-method |
| CORS | exact origin allow-list | API CorsIntegrationTest; public-surface §5 |
| Security headers | web: CSP, HSTS, frame, referrer, permissions (built `_headers`); API: HSTS and security headers | U lib/security/csp; static-host-smoke; API SecurityHeaders, HstsHeader; public-surface §5; ZAP |
| Injection, XSS | hostile input (script, SQL) in search, forms and tracking asserted inert in the rendered page and harmless at the API | public-surface §7; API CatalogFullTextSearch (special characters); ZAP active (opt-in) |
| Sensitive information exposure | public DTOs never carry staff figures; errors carry no stack/secret; no token in URLs; bundle has no secret | API PublicApi, RequestLoggingAndErrorContract; observability; `bundle-secrets`; contract check |
| Rate limiting | search, reservation submit/lookup (per client and per reference), uploads, account writes | API RateLimit, ReservationRateLimit, CatalogSearchRateLimit, RateLimiterFirstRequestRace |
| File upload validation | type by signature, size, declared-vs-actual, EXIF stripped, only the requester completes, expired URL refused | API AdminProductImageApi, UploadLifecycle, UploadCleanup, ImageIoSanitizer, ReceiptFile; full-stack "storage" |
| Webhooks | Stripe signature required, compared exactly, duplicates once | API OnlinePayment, StripeGatewayConfig, Deduplication |
| Dependencies | `npm audit --omit=dev --audit-level=high` | `npm run audit:deps` (PR workflow) |
| Architecture | no proxy, no relative `/api`, no secret in `VITE_*`, no Next.js | `web-architecture` |

## OWASP ZAP: passive and active are separate

| Mode | Command | What it does | When |
|---|---|---|---|
| **Passive (baseline)** | `npm run test:security` (suite `zap-baseline`, also in the full regression) | `zap-baseline.py` spiders the web app (`/fr`) and only reads responses; `zap-api-scan.py -S` (safe mode, no attack) imports the API's generated OpenAPI document and checks every answer | every full regression |
| **Active** | `npm run test:security:active` (suite `zap-active`) | `zap-full-scan.py` on the web app and an active `zap-api-scan.py` on the API: sends attack payloads | on demand and weekly (`security-performance.yml`), **only against the disposable local stack** |

Both run the official image `ghcr.io/zaproxy/zaproxy:stable` (`node testing/run.mjs setup` pulls it) with host networking and write to `artifacts/testing/<id>/security/zap-*/`
(`report.md`, `findings.json`, and ZAP's own html/json/md per target).

**Policy** (`testing/security/zap.mjs`): a **High** alert fails the run; a **Medium** alert fails unless it is accepted; Low and Informational are reported.

## False positives and accepted findings

`testing/security/zap-accepted.json` lists accepted Medium alerts. An entry names the **exact** alert (plugin id **and** alert name; a plugin such as 10055 "CSP" covers
several different findings, so accepting by plugin id alone would hide a future, different one), the targets, the reason, who decided and when, and the remediation that would
remove it. Rules:

1. Read the alert and its instances in `web.html`/`api.html`; reproduce it.
2. A real problem is fixed in the code, with a regression test when one is possible. It is never accepted to make the run pass.
3. A false positive (the scanner's assumption does not hold for this application) is accepted with the evidence in `reason`.
4. An accepted risk (real, deliberate, bounded) is accepted only with an owner decision and a remediation path.
5. High alerts are never accepted in the file.

### Current findings (local stack, 2026-12-09)

| Target | Risk | Alert | Decision |
|---|---|---|---|
| web | Medium | CSP: `style-src 'unsafe-inline'` | **Accepted risk**, existing decision in `src/lib/security/csp.ts`: inline style attributes come from React `style` props and the prerendered pages; styles cannot run script, and `script-src` is `'self'` only in production. Remediation: hash or remove inline styles, then drop `'unsafe-inline'` from `style-src`. |
| web | Low | Cross-Origin-Embedder-Policy / Cross-Origin-Resource-Policy missing | reported; COEP would block cross-origin images (R2) without CORP on that host. Candidate: `Cross-Origin-Resource-Policy: same-site` on the static host after checking image delivery |
| api | Low | Cross-Origin-Resource-Policy missing | reported; the API is called cross-origin by design (CORS); CORP `cross-origin` would only state the default |
| web/api | Informational | suspicious comments in a vendor bundle, cacheability, client-error responses during the API import, modern web application | reported; no action |

Open security decisions recorded elsewhere (not test failures): session cookie not HttpOnly (Supabase browser client; D16), see `docs/audit-2026-11-29.md`.
