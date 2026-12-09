# Security audit: database and infrastructure exposure through the frontend

**Target:** `https://dev.anadepot.com` (`/ht`, `/fr`, catalog, auth, account, admin entry), its API `https://ana-depot-api-671ab563217a.herokuapp.com`, and its Supabase project `fkffuvmedrqpttqtrxgt`.
**Date:** 2026-12-08 (probes run 2026-12-09 00:33–01:20 UTC).
**Mode:** read-only. No credentials were submitted, no data was written, no configuration was changed. Secret values are never reproduced here; the Supabase publishable key appears only as `sb_publishable_<REDACTED>`.
**Trigger:** Wappalyzer lists React, React Router, **PostgreSQL**, Supabase, Tailwind CSS, Lucide and PWA on `https://dev.anadepot.com/ht`.

---

## A. Executive summary

**The browser frontend does not expose PostgreSQL.** The evidence:

- The browser never connects to a database. A clean Chromium session across 15 routes contacted three hosts: the static site, the Spring Boot API, and Supabase **Auth** (`GET /auth/v1/settings`, only on the auth screens). It sent no PostgREST, GraphQL, Storage, Realtime or WebSocket traffic.
- There are no database credentials, connection strings, JDBC URLs, database hosts or ports, service-role or secret keys, or source maps in the live assets. A fresh production build from current source is equally clean. The only Supabase key shipped is the **publishable** key (`sb_publishable_…`), which is public by design.
- No database client is installed or imported. `@supabase/postgrest-js` is in the bundle only as a transitive part of `@supabase/supabase-js`, and no application code calls it.
- The API leaks nothing about the database. All actuator endpoints except `health` return 401, Swagger/OpenAPI are off, and malformed input produces typed `ProblemDetail` errors with no SQL, JDBC, Hibernate or stack-trace content.

**Why Wappalyzer says PostgreSQL:** its `Supabase` rule carries `"implies": ["PostgreSQL"]`, and PostgreSQL has **no detection pattern of its own**. The label is a fact about Supabase as a product. Nothing on the site was observed (section B).

The audit found one real defect, unrelated to the database. The dev site is served by a **Render static site** instead of the documented Cloudflare Worker, so the generated `_headers` and `_redirects` are not applied. The result is no CSP, no X-Frame-Options or HSTS, and 404s on direct links to `/auth`, `/account` and `/admin` (F-01). Two items on the Supabase project need hardening and verification (F-03, F-04).

**Verdict: 2. Informational** (section G).

---

## B. Wappalyzer analysis

| Question | Finding | Evidence |
|---|---|---|
| Does PostgreSQL have its own fingerprint? | **No.** The `PostgreSQL` entry has no `headers`, `html`, `scripts`, `js`, `cookies`, `dom` or `url` patterns. It only has a category, CPE, icon and website. | Open Wappalyzer rule set (`enthec/webappanalyzer`, `src/technologies/p.json`) |
| What implies PostgreSQL? | **Only `Supabase`**: `"implies": ["PostgreSQL"]`. No other technology in the `s`/`p` files implies it. | `src/technologies/s.json`, entry `Supabase` |
| Is Supabase detected correctly? | **Yes.** The site really uses Supabase (Auth): the bundle ships `@supabase/supabase-js` (`vendor-supabase-*.js`), the project URL is inlined (`VITE_SUPABASE_URL`), and the auth screens call `https://<ref>.supabase.co/auth/v1/settings`. | Bundle scan; Playwright capture (section E) |
| Which Supabase pattern fires? | Not pinned down exactly. In the open rule set, the Supabase patterns (`scripts: \.supabase\.co/`, `js: createClient`, `supabase.storageKey`…) do not match this bundle's static text literally (the project URL ends in `.supabase.co` with no slash, and `createClient` is not a global). The commercial extension uses a newer, closed rule set. Most likely it matches the supabase-js code or the runtime request to `*.supabase.co`. | Bundle grep |
| HTTP headers / HTML / API content / error messages? | **No.** No response header, HTML, API body or error mentions PostgreSQL, SQL or JDBC. | Sections E.2, E.4 |
| Publicly accessible infrastructure / browser connection to PostgreSQL? | **No browser connection.** Wappalyzer does not probe ports. | Section E.3 |

**Conclusion:** the PostgreSQL label is **technology inference** ("Supabase ⇒ PostgreSQL"). It is not infrastructure identification, network connectivity or database access. It happens to be true, because the backend does use PostgreSQL, but nothing the site serves reveals that.

| Category | Status |
|---|---|
| Technology identification (PostgreSQL is part of the stack) | Inferred by Wappalyzer via Supabase; true |
| Infrastructure identification (which DB host) | Not disclosed by the frontend. The Supabase project ref is public by design; the *conventional* `db.<ref>.supabase.co` host is derivable from it (F-04) |
| Network connectivity browser → DB | **None observed** |
| Unauthorized database access | **None demonstrated** |

---

## C. Findings

### F-01 — Dev site served by a host that ignores `_headers` / `_redirects` — **Medium** — Confirmed

- **Component:** deployment of `dev.anadepot.com` (outside this repository).
- **Evidence:** every response carries `rndr-id` (Render) behind Cloudflare. `GET /_headers` and `GET /_redirects` return **200 `binary/octet-stream`**, so they are served as files, not applied. Live `GET /ht` returns only `x-content-type-options: nosniff` and `cache-control: public, max-age=0, s-maxage=300`. The `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and HSTS defined in the generated `_headers` are **absent**. Direct loads of `/fr/auth/login`, `/fr/admin` and `/ht/account` return **404** "Page introuvable", and `/fr/admin` is not `no-store`. Inside the SPA, the same routes work (login page renders; `/fr/account` → `/fr/auth/login?next=%2Faccount`; `/fr/admin` → `…?next=%2Fadmin`).
- **Reproduce:** `curl -sI https://dev.anadepot.com/ht`; `curl -s -o /dev/null -w '%{http_code}' https://dev.anadepot.com/fr/auth/login` → `404`; `curl -sI https://dev.anadepot.com/_headers` → 200.
- **Impact:**
  - Without `frame-ancestors`/`X-Frame-Options`, the sign-in and admin screens can be framed (clickjacking).
  - Without a CSP there is no second line of defence against script injection.
  - Without HSTS, a first visit can be downgraded.
  - OAuth/e-mail callbacks and deep links to `/auth/callback` 404 on direct load, and the auth code stays in the URL.
  - Not database-related, and no data is exposed: the `s-maxage=300` HTML is the same public shell for everyone, and private data comes only from `no-store` API responses.
- **Known:** already diagnosed in [`docs/migration/report.md`](migration/report.md) ("Root cause: the host, not the application").
- **Remediation:** serve dev from the documented Worker (`npm run cf:deploy:dev`, then move the `dev.anadepot.com` route; owner authorization required, `docs/deployment.md`). If Render stays, translate `dist/_headers` and `dist/_redirects` into Render's header and rewrite rules. Make sure `_headers`/`_redirects` are not served.
- **Regression test:** `node scripts/cf-smoke.mjs https://dev.anadepot.com --api=https://ana-depot-api-671ab563217a.herokuapp.com` (already detects a host that ignores `_redirects`). Also assert that `curl -sI /ht` contains `content-security-policy` and `x-frame-options`, and that `/_headers` returns 404.

### F-02 — Build-only routing/header files downloadable — **Informational** — Confirmed

- `GET /_headers` and `/_redirects` (consequence of F-01) reveal the CSP `connect-src` (Supabase project URL + API origin) and the route table. Both are already public through the JS bundle and `robots.txt`, so nothing new is disclosed. This is fixed together with F-01.

### F-03 — Supabase Data API (PostgREST/GraphQL) enabled on the auth project; anonymous table access not verifiable — **Low** — Suspected (unverified)

- **Component:** Supabase project `fkffuvmedrqpttqtrxgt`, Data API.
- **Evidence (publishable key, GET/read-only):**
  - `GET /rest/v1/` → 401 "Secret API key required" (schema introspection closed: good).
  - `GET /rest/v1/{products,reservations,customers,staff_members,user_accounts,payments,store_settings}?select=*&limit=1` → **503 `PGRST002`** "Could not query the database for the schema cache".
  - `POST /graphql/v1` (introspection) → 503 `PGRST002`.
  - `GET /storage/v1/bucket` → 200 `[]`.
  - The Data API is therefore **switched on** but currently cannot reach its database, so whether `anon` could read tables **cannot be tested today**.
- **Mitigation already in code:** migration `V11__data_api_lockdown.sql` enables RLS on every table and revokes all privileges (and default privileges) from `anon`, `authenticated` and `service_role`; V14–V18 do the same for new tables. `docs/audit-2026-11-29.md` records that the hosted verification of this lockdown was **BLOCKED (0 of 15 run)**, so it has never been proven against the hosted project.
- **Impact if the lockdown were missing:** anyone holding the public key could read or write business tables directly, bypassing Spring Boot. That would be Critical. It is **not demonstrated**.
- **Remediation:** the API does not use the Data API (`../ana-depot-api/docs/supabase-database.md`), so **disable it** (Dashboard → Project Settings → Data API → off, or remove `public` from *Exposed schemas*). Then confirm `/rest/v1/products` returns an error that is neither data nor `[]`. Separately, run the blocked hosted verification of V11 (`has_table_privilege('anon', …)` = false for every table).
- **Regression test:** an anonymous probe in CI or smoke tests: `GET $SUPABASE_URL/rest/v1/products?select=*&limit=1` with the publishable key must not return 200.

### F-04 — Supabase PostgreSQL endpoint reachable from the internet — **Low** — Confirmed reachable; use by the API unverified

- **Evidence:** `db.fkffuvmedrqpttqtrxgt.supabase.co` resolves (AAAA only) and accepts TCP on **5432** and **6543**. Only a TCP connect was made: no PostgreSQL handshake, no login attempt. This is Supabase's default. The hostname follows from the public project ref, so it is *derivable*, not *leaked*: it appears in no asset or response. Whether the Heroku API's `SPRING_DATASOURCE_URL` points at this project was not verified (backend secrets were not read).
- **Impact:** an attacker can attempt password guessing against PostgreSQL. With a strong, unique `ana_app` password and `sslmode=require` the risk is low. Nothing in the frontend helps such an attempt.
- **Remediation:** if this project hosts the application database, enable Supabase **Network Restrictions** (allow only the backend's egress addresses; Heroku needs a static-egress add-on or Private Space, otherwise use the session pooler with restrictions) and **Enforce SSL**. Rotate the database password if it was ever shared outside the secret store. If the database lives elsewhere, document that and keep this project's database unused.

### F-05 — API sends no `Strict-Transport-Security` — **Low** — Confirmed

- **Evidence:** the `/actuator/health` and `/api/v1/*` responses contain CSP `default-src 'none'`, `X-Frame-Options: DENY` and `no-store`, but no HSTS. `ana.headers.hsts` defaults to `${ANA_HSTS_ENABLED:false}`.
- **Remediation:** set `ANA_HSTS_ENABLED=true` on the deployed API (Heroku terminates TLS, so the app must send the header). **Test:** `curl -sI <api>/actuator/health | grep -i strict-transport-security`.

### F-06 — Anonymous health endpoint lists health groups — **Informational** — Confirmed

- `GET /actuator/health` → `{"groups":["dependencies","liveness","readiness"],"status":"UP"}`; `/actuator/health/dependencies` → `{"status":"UP"}` (`db,storage`). There are no details: `show-details: never`, and no vendor, version, host or pool name. This is acceptable. Optionally restrict `/actuator/health/dependencies` to staff or the private management port.

### F-07 — Full `supabase-js` shipped for an auth-only use — **Informational** — Confirmed

- `vendor-supabase-*.js` (234 kB) contains PostgREST, Storage, Realtime and Functions client code. The application calls only `supabase.auth.*`: in `src`, the only factory is `createBrowserClient` (`src/lib/auth/supabase-browser.ts:19`), and no app chunk contains `.from(` on a Supabase client, `.rpc(`, `.schema(`, `.storage`, `.functions`, `.channel(` or `/rest/v1`. The library code is inert and adds no exposure, because anyone can call PostgREST with the public key without the library (which is why F-03 matters). It is also the likely source of the Wappalyzer fingerprint. Optional: a smaller auth-only client would reduce the bundle, but `@supabase/ssr` requires `supabase-js`, so this is not recommended for security reasons alone.

### Checked and clean

| Check | Result |
|---|---|
| Source: imports of `pg`, `postgres`, `drizzle-orm`, `prisma`, `@prisma/client`, `typeorm`, `knex`, `kysely`, other drivers | None in `src/`, `vite/`, `scripts/`, `e2e/`. `npm ls --all` (clean `npm ci`): no DB driver |
| Source: `DATABASE_URL`, `POSTGRES_*`, `JDBC`, `SPRING_DATASOURCE_*`, `SUPABASE_DB_URL`, `SERVICE_ROLE` | Only in docs, local E2E stack scripts (loopback Docker Postgres), and guards that **refuse** such values (`vite/plugins.ts:34`, `scripts/check-architecture.mjs:68`, `src/lib/auth/config.ts:56-61`) |
| `.env*` | Only `.env.example` (placeholders); `.env*` is gitignored. `wrangler*.jsonc` hold no `vars` |
| Live and rebuilt bundles: connection strings, `jdbc:`, `:5432/:6543`, pooler hosts, `sb_secret_`, service-role JWTs, Stripe secrets, SQL statements | None. The only `POSTGRES_CHANGES` match is a realtime-js enum constant |
| Source maps | `sourcemap: false` (`vite.config.ts`). 0 `.map` files, 0 `sourceMappingURL`. `/assets/*.js.map` → 404 |
| Service worker / manifest | `sw.js` and `manifest.webmanifest` contain no secrets. Runtime caches hold only shell/static assets and 3 public catalog API reads (`/api/v1/products`, `/categories`) |
| Browser storage after the session | No cookies (anonymous); localStorage `ana.pwa.visits`; sessionStorage `ana.pwa.counted`, `react-router-scroll-positions` |
| API diagnostics | `/actuator`, `/actuator/{env,configprops,beans,mappings,metrics,prometheus,heapdump,threaddump,loggers,flyway,info}`, `/v3/api-docs`, `/swagger-ui*`, `/error`, `/h2-console`, `/.env`, `/application.yaml` → 401 |
| API error handling | Injection-shaped and malformed inputs → 400/404/415/422 with stable codes, no SQL/JDBC/Hibernate/class names/stack traces |
| API CORS | Only `https://dev.anadepot.com` is allowed; a foreign origin gets 403 "Invalid CORS request" and no `Access-Control-Allow-Origin` |
| API methods | `TRACE`/`DELETE` on public paths → 401 |
| Static host sensitive paths | `/.env`, `/.env.production`, `/.git/config`, `/package.json`, `/vite.config.ts`, `/src/main.tsx`, `/assets/` (listing) → 404 |
| Static host DB ports | `dev.anadepot.com:5432/6543` closed |

---

## D. Architecture compliance

| Requirement | Expected | Observed | Status |
|---|---|---|---|
| Direct PostgreSQL access from browser | Prohibited | No DB driver, no DB host or port in assets, no DB traffic in Chromium | **Compliant** |
| Database credentials in frontend | Prohibited | None in source, live bundle or fresh build; build guards refuse secret keys | **Compliant** |
| Supabase database client usage | Prohibited | No `.from/.rpc/.schema/.storage/.functions/.channel` in app code; no `/rest/v1` traffic | **Compliant** (but see F-03: the Data API is reachable *without* the frontend) |
| Supabase authentication | Allowed | `createBrowserClient` + `supabase.auth.*`; `GET /auth/v1/settings` with the publishable key | **Compliant** |
| Spring Boot API database access | Required | All business reads go to `https://ana-depot-api-…herokuapp.com/api/v1/*`; API uses JDBC + Flyway | **Compliant** |
| Internal database host exposure | Prohibited | Not exposed by any asset or response; `db.<ref>.supabase.co` derivable from the public ref (F-04) | **Compliant** (hardening advised) |
| Public database diagnostics | Prohibited | Actuator detail endpoints 401; health exposes status only | **Compliant** |

---

## E. Evidence

### E.1 Production bundle

- **Live** (`https://dev.anadepot.com`, deployed 2026-12-08 18:01 UTC): 101 assets crawled (all JS, CSS, fonts) plus `sw.js`, `manifest.webmanifest`, `offline.*`, `robots.txt`, `_headers`, `_redirects`. URL hosts in the JS: `ana-depot-api-671ab563217a.herokuapp.com` (5), `fkffuvmedrqpttqtrxgt.supabase.co` (4); the rest are library/doc URLs (`w3.org`, `schema.org`, `react.dev`, `supabase.com`, `localhost` dev defaults inside libraries). One Supabase key: `sb_publishable_<REDACTED>` (46 chars) in `app-shared-*.js`. No JWT, no `sb_secret_`.
- **Fresh build** (Docker `node:24`, `npm ci` + `npm run build` from a copy of current source, with the dev site's public variables): build OK, `npm run check:bundle-secrets` → "no secret material found" (126 files), `npm run check:architecture` → OK (411 source files). An independent grep found the same results as the live scan: 0 maps, no secrets, no SQL. Vendor chunk hashes (`vendor-supabase-CC7U3Vl8`, `vendor-react-lVh0tLoy`, `vendor-query-B06WTBT0`) are **identical** to live.

### E.2 HTTP response samples

```
GET https://dev.anadepot.com/ht                     200
  server: cloudflare · rndr-id: … · cache-control: public, max-age=0, s-maxage=300 · x-content-type-options: nosniff
  (no content-security-policy, x-frame-options, strict-transport-security, referrer-policy)
GET https://dev.anadepot.com/_headers               200 binary/octet-stream (5627 B)
GET https://dev.anadepot.com/fr/auth/login          404 text/html "Page introuvable"

GET <api>/actuator/health                           200 {"groups":["dependencies","liveness","readiness"],"status":"UP"}
  content-security-policy: default-src 'none'; frame-ancestors 'none' · x-frame-options: DENY · cache-control: no-cache, no-store … (no HSTS)
GET <api>/actuator/env                              401 {"code":"unauthenticated",…}
GET <api>/api/v1/products?sort=name;select pg_sleep(1)--   422 {"code":"sort_invalid","detail":"sort must be one of …"}
GET <api>/api/v1/products/' OR 1=1--                 404 {"code":"not_found","detail":"Product not found: ' OR 1=1--"}
POST <api>/api/v1/reservations (body "not json")     400 {"code":"bad_request","detail":"Failed to read request"}
OPTIONS <api>/api/v1/products  Origin: https://evil.example   403 "Invalid CORS request"

GET <supabase>/rest/v1/                              401 "Secret API key required"
GET <supabase>/rest/v1/products?select=*&limit=1     503 {"code":"PGRST002",…"schema cache"…}
GET <supabase>/auth/v1/settings                      200 (provider flags; google enabled)
```

### E.3 Playwright / Chromium network capture

Playwright 1.65.2, Chromium, `mcr.microsoft.com/playwright:v1.65.2-noble`, fresh context, CDP initiators.

| Route | How | Result |
|---|---|---|
| `/ht`, `/fr`, `/fr/products`, `/ht/products` | direct | 200, SPA renders |
| `/fr/products/<unknown slug>` | direct | 404 (catalog is empty on dev: 0 products, 0 categories, so no product page could be tested) |
| `/fr/auth/login` | direct | **404** (F-01) |
| `/fr/auth/login`, `/fr/auth/sign-up`, `/ht/auth/login`, `/fr/auth/forgot-password` | in-app | Rendered (3–4 inputs) |
| `/fr/account`, `/fr/admin` | in-app | Redirect to `/fr/auth/login?next=…` |
| `/fr/cart`, `/fr/reservations`, `/fr/reserve` | in-app | Rendered |

Hosts contacted (both runs): `dev.anadepot.com`, `ana-depot-api-671ab563217a.herokuapp.com`, and `fkffuvmedrqpttqtrxgt.supabase.co` (**one** request, auth screens only).

| Request | Initiator | Notes |
|---|---|---|
| `GET <api>/api/v1/categories`, `/products?…`, `/store/pickup`, `/store/payment-options`, `/store/policies` (+ CORS preflights) | `index-*.js` | `X-Correlation-Id` only; no `Authorization`; ACAO = site; `no-store` |
| `GET <supabase>/auth/v1/settings` | `use-auth-methods-*.js` | `apikey: <REDACTED publishable>`; response carries `sb-project-ref` |
| Service worker (`/sw.js`) | — | Re-fetches shell/static assets and the public catalog reads; no other origin |
| WebSockets | — | **None** |
| Requests to `/rest/v1`, `/graphql/v1`, `/storage/v1`, `/realtime/v1`, any `:5432/:6543` | — | **None** |

### E.4 Source references

- `src/lib/auth/supabase-browser.ts:19`: the only Supabase client (`createBrowserClient`, auth only).
- `src/core/config/env.ts`: the only reader of `import.meta.env`; API origin must be an https origin.
- `vite/plugins.ts:34`: refuses to build when a `VITE_*` holds `sb_secret_…`.
- `src/lib/auth/config.ts:56-61`: rejects secret keys and `service_role` JWTs at run time.
- `scripts/check-architecture.mjs:68`: refuses secret-named `VITE_*` variables.
- `vite.config.ts`: `sourcemap: false`.
- `../ana-depot-api/src/main/resources/application.yaml`: actuator exposure `health,metrics,prometheus`, `show-details: never`, springdoc disabled; `SecurityConfig.java:42-43` (health public, metrics staff-only, prometheus denied).
- `../ana-depot-api/src/main/resources/db/migration/V11__data_api_lockdown.sql`: RLS + revokes for the Supabase API roles.

### E.5 Wappalyzer rule evidence

`enthec/webappanalyzer` `src/technologies/s.json` → `Supabase.implies = ["PostgreSQL"]`; `p.json` → `PostgreSQL` = `{cats:[34], cpe, description, icon, oss, website}` (no patterns). Only `Supabase` implies `PostgreSQL` across those files.

---

## F. Remediation plan (not implemented)

| # | Finding | Change | Where | Security effect | Regression test |
|---|---|---|---|---|---|
| 1 | F-01/F-02 | Serve dev from Worker `ana-depot-web-spa-dev` (or port `_headers`/`_redirects` to Render's header and rewrite config) | Cloudflare/Render dashboards; `docs/deployment.md` | CSP, anti-framing, HSTS, `no-store` on private routes; callbacks work | `scripts/cf-smoke.mjs` 65/65; header assertions; `/_headers` → 404 |
| 2 | F-03 | Disable the Supabase Data API (or remove `public` from exposed schemas); run the hosted V11 verification | Supabase dashboard; `../ana-depot-api/docs/supabase-database.md` | Removes the only browser-reachable path to table data that bypasses Spring Boot | Anonymous `GET /rest/v1/products` ≠ 200 in smoke tests; SQL check `has_table_privilege('anon', t, 'select') = false` for all tables |
| 3 | F-04 | Network Restrictions + Enforce SSL on the Supabase DB (if it hosts the app DB); strong `ana_app` password | Supabase dashboard; Heroku egress | Port reachable only from the backend | Connect from an outside address fails before authentication |
| 4 | F-05 | `ANA_HSTS_ENABLED=true` | Heroku config vars | HTTPS-only API | `curl -sI <api>/actuator/health` has `strict-transport-security` |
| 5 | F-06 | Optional: move `/actuator/health/dependencies` to the management port | `application.yaml`, `SecurityConfig` | Less operational signal to the public | Anonymous request → 401/404 |

---

## G. Final verdict

**2. Informational.** PostgreSQL is identifiable as part of the stack, but no sensitive database infrastructure or database access is exposed through the frontend.

- Wappalyzer's PostgreSQL entry is a pure `Supabase ⇒ PostgreSQL` implication. No header, asset, response or connection reveals PostgreSQL.
- The browser talks only to the static host, the Spring Boot API and Supabase **Auth**. No credentials, connection strings, database hosts, ports, secret keys or source maps exist in the live or freshly built assets.
- The API keeps all diagnostics behind authentication and returns sanitized errors.

**Caveats that keep this short of "Clean":**

- F-01 is a real (non-database) hardening gap on the dev deployment and should be fixed before production uses the same hosting.
- F-03 could not be verified because the Supabase Data API was unhealthy (`PGRST002`) during the audit. If the V11 lockdown were absent on the hosted project, that path would be a **Critical** direct-database exposure that does not depend on the frontend at all. Disabling the Data API removes the question entirely.
