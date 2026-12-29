# Ana Dépôt

**Project guide for developers and for the store owner.** This repository (`ana-depot-web`) holds the storefront and the administration; its sibling
[`ana-depot-api`](https://github.com/jodfedlet/ana-depot-api) holds the backend. This README is the starting point for both, written so that you can set the project up, run it,
give the store owner access to the administration and deploy it without searching through other files. Specialised documents are linked where more depth exists.

> **Evidence labels used below.** *Verified locally* = run on a developer machine against a local Supabase stack, local PostgreSQL and MinIO.
> *Documented, not verified* = written from the code and the vendor's documentation but never exercised against a hosted service.
> **Nothing in this repository has been verified against a hosted Supabase project, a Google OAuth client, a real Cloudflare account or real Cloudflare R2.**
> Where this README tells you to click through a hosted dashboard, the labels are those of the dashboard at the time of writing and may differ slightly; the *setting* is what matters.

## Table of contents
1. [Project overview](#1-project-overview)
2. [Architecture and technology stack](#2-architecture-and-technology-stack)
3. [Prerequisites](#3-prerequisites)
4. [Local development setup](#4-local-development-setup)
5. [Supabase setup](#5-supabase-setup)
6. [Store Owner Setup](#6-store-owner-setup)
7. [Application usage](#7-application-usage)
8. [Testing](#8-testing)
9. [Deployment](#9-deployment)
10. [Troubleshooting](#10-troubleshooting)
11. [Documentation map](#11-documentation-map)

---

## 1. Project overview

**Ana Dépôt** is an online storefront for **one seller** of **physical, general-merchandise products** (retail and wholesale from the same catalog). Customers order online and receive by **home delivery** (where the store has set up a delivery zone)
or **store pickup**.

- **Who it serves:** customers who browse and order online, and the store's team who run the shop from the administration. Launch market: Haiti.
- **How a sale works:** the customer orders online (no account needed), chooses delivery or pickup and one of the payment methods the store offers: card with hosted Stripe Checkout (**off** until configured),
  MonCash or NatCash (receipt checked by the team; offered once a number is saved), cash on delivery, or cash at pickup. The store confirms and prepares the order, then delivers it or hands it over. Delivery and cash on delivery are **off** until switched on in the administration.
  Code and API names still say *reservation* for an order.
- **Languages:** French, Haitian Creole and English. Every page has **one address**, the same in every language (`/products`, `/admin`; never `/fr/...`). The language is the one the person chose, else the one saved from an earlier visit, else the browser's, else English; a signed-in person's choice is kept in their account. Store content is written in French and Haitian Creole. Haitian Creole text has not yet been reviewed by a native speaker.
- **Currencies:** **HTG and USD**. A product can have a price in each. There is **no exchange rate and no conversion anywhere**: amounts in different currencies are never added or compared; totals are kept per currency.

| Customers can | The administration (team members) can |
|---|---|
| browse and search the catalog, filter by category and currency, see wholesale price tiers | manage categories (with their attributes), products (draft → publish, images, variants, per-currency prices and wholesale tiers) |
| keep a cart on their device | see and adjust stock (add, reduce, recount with a reason) |
| order as a guest, optionally with an account; delivery or pickup | handle orders: accept, reject, prepare, send out for delivery, record payments, hand over, cancel, add notes; set delivery zones and fees |
| track an order (reference + phone, or from their account), change payment method, cancel before preparation | read customers (derived from orders) and reports per currency |
| create an account (optional), sign in with e-mail or with any OAuth provider the store enables (Google, Apple, Facebook, GitHub…), recover a password | set pickup details (address, hours, hold period, instructions), see notification outcomes |
| install the site as an app and browse recently seen pages offline | invite colleagues with one-time codes, with three fixed roles (Owner, Manager, Staff), and protect sign-in with a second factor |

The product rules (catalog attributes, per-currency pricing, stock, money contract) are in [docs/product-model.md](docs/product-model.md); the open business decisions and their status are in
[`ana-depot-api/docs/decisions.md`](../ana-depot-api/docs/decisions.md).

## 2. Architecture and technology stack

Only technologies that are actually used:

| Layer | Technology |
|---|---|
| Web app (storefront **and** administration, one static single-page app) | **Vite 8** + **React 19.3.0**, **React Router 8** (data router, lazy routes), **TanStack Query 5** (server state), TypeScript (strict), Tailwind CSS 4.3, `lucide-react`, Radix UI primitives. No server runtime: the build is static files |
| Authentication UI | The official **Supabase UI Library** blocks `password-based-auth-nextjs` and `social-auth-nextjs`, copied as source into `src/components/auth-block/` (no custom login/sign-up/recovery forms) |
| Authentication client | `@supabase/supabase-js` 2.x, `@supabase/ssr` `createBrowserClient` (cookie session storage, PKCE); never localStorage tokens |
| Backend ([`ana-depot-api`](../ana-depot-api)) | **Spring Boot 4.1.2**, **Java 25**, Maven, Spring Data JPA, Flyway (schema migrations V1…V20), Hibernate in `validate` mode |
| Database | **PostgreSQL 14+ on any standard host** (Azure, AWS RDS, Supabase-hosted, self-hosted…). The database is **independent of Supabase** (ADR 0016): the API connects over plain JDBC, uses no Supabase API, role or extension, and is tested on plain PostgreSQL 14–18. Plain PostgreSQL 17 locally |
| Identity | **Supabase Auth, and only that** (users, sign-in, OAuth providers, MFA, auth e-mails). The API only *verifies* Supabase JWTs (ES256/RS256 through the project's JWKS); it never sees passwords and holds no Supabase secret key |
| Product images | **Cloudflare R2** (S3 API, presigned uploads); **MinIO** stands in locally. Supabase Storage is deliberately not used |
| Online payment (optional, off by default) | **Stripe Checkout** (hosted page), webhooks to the API |
| E-mail to customers | SMTP from the API (`ANA_MAIL_*`); `log` mode writes files instead in development |
| Web hosting | A static host, no server code. `dist/` holds a file for every address without a parameter; addresses with a parameter, and the security headers, are generated as `_redirects`/`_headers` (**Cloudflare Workers static assets**, the approved target) and as `.hosting/manifest.json` (**Render**, applied with `scripts/render-configure.mjs`). Unknown addresses are real 404s |
| API hosting | A container image (`ana-depot-api/Dockerfile`); the documented target is an **Azure Container App** deployed by a GitHub Actions workflow (dev). Any container host works |
| Installable app | A hand-written service worker and web manifest (PWA) |
| Tests | Vitest + React Testing Library (unit/component), Playwright Test (`e2e/spa`: routing, API-origin, SEO, PWA, axe) and Playwright-driven Chromium scripts (`e2e/`), JUnit + Testcontainers (API) |

```
                         ┌────────────────────────── visitor's browser ───────────────────────────┐
                         │  Storefront (/, /products)    Administration (/admin)                   │
                         │  one static SPA (Vite) · service worker (PWA) · cart in localStorage    │
                         └───────┬───────────────────────────┬──────────────────────┬──────────────┘
                                 │ sign-in, sign-up,         │ Bearer JWT           │ image PUT
                                 │ recovery, MFA             │ /api/v1/**           │ (presigned URL)
                                 ▼                           ▼                      ▼
   ┌──────────────────────────────────┐   ┌──────────────────────────────┐   ┌────────────────────┐
   │ Supabase Auth (GoTrue)           │   │ ana-depot-api (Spring Boot)  │   │ Cloudflare R2      │
   │ users, OAuth, e-mail+password,   │◄──┤ verifies the JWT via JWKS    │──►│ product images     │
   │ MFA (TOTP), e-mails              │   │ decides STAFF from its own   │   └────────────────────┘
   └──────────────────────────────────┘   │ table staff_members          │   ┌────────────────────┐
                 ▲                        │ rules: reservations, stock,  │──►│ Stripe (optional)  │
   browser: GET /auth/v1/settings         │ prices, payments, audit      │◄──┤ Checkout + webhook │
   (which sign-in methods exist)          └──────────────┬───────────────┘   └────────────────────┘
   The static host (Cloudflare) serves only files: no /api route,  │ JDBC      ┌────────────────────┐
   no proxy. Every API call above goes from the browser to the API origin.   │ SMTP provider      │
                                          ┌──────────────────────────────┐ ──► │ customer e-mails   │
                                          │ PostgreSQL (any provider)    │     └────────────────────┘
                                          │ business data + staff_members│
                                          └──────────────────────────────┘
```

Two rules shape everything:

- **Identity is not authorization.** Supabase says *who* someone is. Only a row in the backend's `staff_members` table makes them staff. A customer account is never staff, and nothing in a token's
  metadata can grant access. The administration renders nothing for anyone the API does not confirm as staff (`GET /api/v1/me`, default deny), and **the API authorizes every `/api/v1/admin/**` call itself**: the browser-side gate is display only.
- **The backend owns the application context.** After sign-in the web app calls `GET /api/v1/me` and shows the profile, the preferred currency and the account status from that answer. Preferences live in the API database (`user_accounts`), not in Supabase. A suspended account is refused by the API on the next request; hiding a button is not the protection.
- **The backend is the rule engine.** The web app never computes prices, stock or statuses; it displays what the API answers. A preferred currency only chooses which of a product's own prices (HTG or USD) is shown first. Prices are never converted.

### Repository structure

The project is **two separate Git repositories**, to be cloned side by side (the web docs link to `../ana-depot-api`):

```
ana-depot/                       (a plain folder of your choice)
├── ana-depot-web/               this repository
│   ├── src/app/                 the SPA shell: router/ (route table: one address per page, redirects of former addresses), layouts/, pages/ (one module per route)
│   ├── src/core/                config/env.ts (the ONE reader of VITE_* values, validated), query/ (TanStack Query client)
│   ├── src/features/            screens per area (catalog, cart, reservations, account, admin, ...)
│   ├── src/components/          ui primitives, layout, auth-block/ (the Supabase UI blocks)
│   ├── src/lib/                 pure logic: api/ (typed client), auth/, admin/, catalog/, pwa/, security/
│   ├── src/i18n/                dictionaries (fr, ht) and helpers
│   ├── e2e/                     browser suites;  scripts/  build guards and smoke tools
│   ├── docs/                    authentication, deployment, PWA, SEO, design system, integration guides
│   ├── vite.config.ts, vite/    build, prerendering of public pages, generated _redirects/_headers/robots/sitemap, service worker
│   └── wrangler*.jsonc          Cloudflare static-assets configuration (production and development): ./dist only, no Worker script
└── ana-depot-api/               the backend
    ├── src/main/java/com/anadepot/   core (domain, no framework) and infra (web, persistence, security)
    ├── src/main/resources/db/migration/   Flyway migrations
    ├── dev/supabase/            the local Supabase stack (config.toml, e-mail templates)
    ├── dev/staging/             environment checker and deployed-response probe
    └── docs/                    API contract, auth, database, deployment, decisions, ADRs
```

## 3. Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| **Node.js** | **24** (`.node-version`; Wrangler needs ≥ 22.12) | the web app |
| **npm** | **11.6.1** (`packageManager`) | the web app |
| **Java (JDK)** | **25** (e.g. Temurin 25 via SDKMAN) | the API |
| **Maven** | 3.9+ (`mvn`), or the wrapper `./mvnw` in `ana-depot-api` | the API |
| **Docker** | recent | local PostgreSQL (`compose.yaml`), the local Supabase Auth stack, and every API integration test (Testcontainers) |
| **Supabase CLI** | 2.67.1 was used | the *local* Supabase stack (not needed if you only use a hosted project) |
| **Git** | any | cloning |
| Chromium (Playwright's) | `npx playwright install chromium` | only for the browser suites. They look in `PLAYWRIGHT_BROWSERS_PATH` or `~/.cache/ms-playwright`; `CHROMIUM_PATH=/path/to/chrome` overrides |
| Wrangler | installed by `npm install` (`devDependency`) | serving the production build locally exactly as Cloudflare does (`npm run serve:static`), and deployments |
| Azure CLI (`az`) | any | only to operate the Azure Container App |

Supported development environment: Linux or macOS with Docker. (The commands below were exercised on Linux.) A **Supabase project** is required to sign in: either the local stack (§4) or a hosted project (§5).

## 4. Local development setup

Everything below is *verified locally* unless stated otherwise. You need four things running: a PostgreSQL database (independent of Supabase), Supabase Auth (identity only), the API, and the web app.

### 4.1 Clone and install

```bash
mkdir ana-depot && cd ana-depot
git clone git@github.com:jodfedlet/ana-depot-api.git
git clone git@github.com:jodfedlet/ana-depot-web.git
cd ana-depot-web && npm install
```

### 4.2 Start a local Supabase (identity + e-mail catcher)

```bash
cd ../ana-depot-api/dev
# one-time: an ES256 signing key (private, git-ignored) so tokens are asymmetric like a hosted project's
supabase gen signing-key --algorithm ES256 --workdir . | head -1 | python3 -c "import sys,json; json.dump([json.loads(sys.stdin.readline())], open('supabase/signing_key.json','w'))"
chmod 600 supabase/signing_key.json
supabase start --workdir . -x realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta,storage-api
supabase status --workdir .      # prints API URL (http://127.0.0.1:54321) and the PUBLISHABLE key
docker restart supabase_auth_ana-depot   # makes sure the bilingual e-mail templates were loaded (docs/local-supabase.md)
```
Verification e-mails never leave your machine: read them in **Mailpit** at <http://127.0.0.1:54324>. More: [`ana-depot-api/docs/local-supabase.md`](../ana-depot-api/docs/local-supabase.md).

### 4.3 Start the database and the API

```bash
cd ../                                   # ana-depot-api
export JAVA_HOME=~/.sdkman/candidates/java/25.0.1-tem     # or wherever your JDK 25 is
cp .env.example .env
$EDITOR .env      # replace SPRING_DATASOURCE_PASSWORD from the local-only sample
set -a; source .env; set +a              # Spring does not read .env itself
docker compose up -d postgres
mvn spring-boot:run                       # .env.example selects local and includes local Supabase URL/issuer defaults
curl localhost:8080/actuator/health                  # {"status":"UP"}
```
**Database migrations** are applied automatically by the API at every start (Flyway, `src/main/resources/db/migration`); there is no separate step. Hibernate only validates that the entities match the schema.
The API example supplies local database and Supabase URL defaults. Replace the local database password; uncomment and fill only optional integration groups you use. Never uncomment half of the R2 group: leave it all unset to keep image uploads disabled.

### 4.4 Configure and start the web app

```bash
cd ../ana-depot-web
cp .env.example .env.local
```
The example already points at the local API and Supabase URL. Copy the publishable key printed by `supabase status` into `.env.local`:
```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<the publishable key printed by `supabase status`>
```
```bash
npm run dev          # Vite dev server on http://127.0.0.1:3000
```
**Open the site as `http://127.0.0.1:3000`, not `localhost:3000`:** the local Supabase redirect allow-list (`dev/supabase/config.toml`) names `127.0.0.1:3000` and `localhost:3100`/`127.0.0.1:3100`, and the local API's CORS allow-list must name the same origin.
The browser calls the API **directly** at `VITE_API_BASE_URL` (no proxy), so the API must allow the dev origin in `ANA_CORS_ALLOWED_ORIGINS`. A hosted API that does not allow `http://127.0.0.1:3000` answers CORS errors: use the local API, not a proxy.

Production build, served the way Cloudflare serves it:
```bash
npm run build          # type-check + vite build -> dist/ (prerendered public pages, _redirects, _headers, robots.txt, sitemap.xml, sw.js)
npm run serve:static   # wrangler dev on http://127.0.0.1:4173 (static assets only)
```

### 4.5 Verify the storefront

1. `http://127.0.0.1:3000` shows the home page in your browser's language; the language selector switches it without changing the address.
2. The home page and `/products` load (an empty catalog says so; products appear once the store creates them, §7).
3. `/auth/sign-up` shows the account form. Create an account, open Mailpit (<http://127.0.0.1:54324>), click the verification link, sign in.
4. `/admin` shows **"Accès refusé"** for that account. That is correct: the account is a customer until it is provisioned as the administrator (§6).

### 4.6 Environment variable reference

**Web app** (`.env.local` locally; **build** variables in CI/Cloudflare). Everything is read at BUILD time: there is no runtime configuration and no server. `VITE_*` values are **public** (inlined into the JavaScript every visitor downloads); never put a secret in one. `VITE_API_BASE_URL` is the only Spring Boot origin and has **no fallback**: missing or invalid, the build stops (and a dev build shows a configuration error page). Full commented list: [`.env.example`](.env.example).

| Variable | Scope | Purpose / requirement |
|---|---|---|
| `VITE_SUPABASE_URL` | Build, public | Required for Supabase Auth; local default is `http://127.0.0.1:54321`. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`) | Build, public | Required for sign-in; use only the project's public key. The build rejects service-role/secret keys. |
| `VITE_API_BASE_URL` | Build, public | **Required.** The exact Spring Boot origin per environment, an origin only (no `/api/v1`), `https://` in production builds (`VITE_ALLOW_LOOPBACK_HTTP_API=true` allows a loopback `http://` API for local production builds). Never the site's own origin. DEV: `https://ana-depot-api-671ab563217a.herokuapp.com`. |
| `VITE_SITE_URL` | Build, public | Required in production for canonical URLs, sitemap and robots; set to the local web origin during development. |
| `VITE_ASSET_ORIGINS` | Build, public | Set in deployments serving product images; comma-separated R2/CDN origins used by CSP and the service worker. |
| `VITE_AUTH_OAUTH_PROVIDERS` | Build, public | Optional OAuth provider allow-list and order; empty offers every provider Supabase reports enabled. |
| `VITE_APP_ENV` | Build, public | `development` or `production`: where error reports say they come from. Anything else counts as development. |
| `VITE_SENTRY_DSN` | Build, public | Optional. Sends error reports to Sentry (`src/lib/observability/sentry.ts`) and allows its host in the CSP; empty = `console.error` only. |
| `VITE_API_DEBUG` | Build, public | Optional browser diagnostic logging; normally false/unset in production. |
| `PWA_VERSION` | Build | Optional service-worker cache version; otherwise generated per build. |
| `PRERENDER_CATALOG` | Build | `auto` (default): product/category pages are prerendered from the PUBLIC API when reachable at build time, skipped with a warning otherwise; `required` fails the build instead; `off` skips it. |
| `SECURITY_HTTPS_ONLY` | Build | `true` for HTTPS deployments: HSTS and `upgrade-insecure-requests` in the generated `_headers`. Auth cookies are `Secure` whenever the page is served over HTTPS. |
| `SECURITY_CSP_REPORT_ONLY` | Build | Optional observe-only CSP mode. |
| `EMBED_ALLOWED_ORIGINS` | Build | Optional comma-separated exact origins allowed to frame embed pages; no wildcards. |
| `VITE_CHECKOUT_TEST_ORIGIN` | Local test build only | Optional fake-Stripe redirect origin; never set in deployment. |

**API** (`ana-depot-api/.env` locally; secrets/variables of the container host in production). Complete list with comments: [`.env.example`](../ana-depot-api/.env.example),
[`docs/staging/api.staging.env.template`](../ana-depot-api/docs/staging/api.staging.env.template), `application.yaml`.

| Variable | Purpose | Required | Where to get it |
|---|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `local` (development) or `prod` (production; **refuses to start** if required settings are missing) | yes | |
| `SPRING_DATASOURCE_URL`, `_USERNAME`, `_PASSWORD` | the PostgreSQL connection (JDBC). *Secret* | yes (`local` profile supplies URL/user) | your PostgreSQL provider's connection string ([`database-providers.md`](../ana-depot-api/docs/database-providers.md); behind a transaction pooler Flyway needs its own direct connection) |
| `SUPABASE_URL` / `SUPABASE_JWT_ISSUER` | where tokens are verified (`<url>/auth/v1`). With both empty **every token is rejected** | yes | Supabase → Project Settings → API |
| `SUPABASE_JWKS_URL`, `SUPABASE_JWT_AUDIENCE` | optional key-set URL override; audience default `authenticated` | no | |
| `ANA_STAFF_REQUIRE_MFA` | staff need a second factor. **Default `true` in profile `prod`**, `false` otherwise | no | |
| `ANA_CORS_ALLOWED_ORIGINS` | exact storefront origins allowed for direct browser-to-API requests (no wildcard) | required for each deployed storefront origin | `https://dev.anadepot.com` for DEV |
| `ANA_TERMS_VERSION` | Optional configuration fallback for the terms published by the API; the storefront reads current terms from `/api/v1/store/policies` | only when configuring terms by environment | |
| `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BASE_URL` | image storage (all or none). *Secrets* | to upload images | Cloudflare → R2 (§5.5) |
| `ANA_MAIL_MODE`, `ANA_MAIL_FROM_ADDRESS`, `ANA_MAIL_SMTP_*`, `ANA_WEB_BASE_URL` | customer e-mail (`smtp` in prod; `log` writes files in development) | prod | your SMTP provider |
| `ANA_STRIPE_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `ANA_STRIPE_ENABLED_CURRENCIES`, `ANA_STRIPE_RETURN_BASE_URL` | optional online payment (off by default) | no | Stripe dashboard ([`docs/payments-stripe.md`](../ana-depot-api/docs/payments-stripe.md)) |
| `ANA_HSTS_ENABLED`, `MANAGEMENT_SERVER_PORT` | HSTS behind a TLS proxy; private management port | prod | |

Never commit real values: `.env*` files are git-ignored and the repository contains placeholders only.

## 5. Supabase setup

A Supabase project provides **identity (Auth) only**; the application database is a separate, provider-independent PostgreSQL (§5.2). Create one project per environment (development and production) and never share keys between them.
Dashboard labels below are those at the time of writing (*documented, not verified* against a hosted project).

### 5.1 Create the project and get the values
Dashboard → *New project* → choose a region (the project's own database password is not used by this application). Then **Project Settings → API**: copy the **Project URL** and the **Publishable key** (these go to the web app, §4.6).
Copy the **secret / service-role key nowhere**: neither application uses it.

### 5.2 Database (not a Supabase setting)
The database is **not** part of the Supabase project. Use any standard PostgreSQL 14+ (a managed service, a container, your own server). The tables are created by the API's Flyway migrations on its first start; you do not run SQL by hand. What *you* configure:
1. A **dedicated application role** that owns the tables (not a superuser), and a connection string with TLS. Provider-neutral instructions, per-provider notes and what has been verified: [`ana-depot-api/docs/database-providers.md`](../ana-depot-api/docs/database-providers.md).
2. Put the connection values in the API's `SPRING_DATASOURCE_*` variables.
3. Nothing in the application needs a Supabase API, role or extension. *Only if you choose to host this database on Supabase,* its provider-specific notes (poolers, Data API lockdown) are in [`supabase-database.md`](../ana-depot-api/docs/supabase-database.md); that is optional and not a requirement.

### 5.3 Authentication

| Where (Dashboard) | Setting | Managed by |
|---|---|---|
| **Authentication → Sign In / Providers** | *Allow new users to sign up*: **ON** to let customers (and the owner) create accounts | manual |
| Authentication → Sign In / Providers → **Email** | provider **enabled**, **Confirm email ON**, minimum password length 8 or more | manual |
| Authentication → Sign In / Providers → **each OAuth provider** you want to offer (Google, Apple, Facebook, GitHub…) | enabled with that provider's client id/secret (§6.3) | manual |
| Authentication → Sign In / Providers → multi-factor section | **TOTP** enabled (enrol + verify). Needed because production staff sign-in requires a second factor | manual |
| **Authentication → URL Configuration** | **Site URL** = your site origin; **Redirect URLs** = `https://<origin>/auth/callback` (plus `http://127.0.0.1:3000/...` if a dev app uses this project). The `?next=` query is not part of the match | manual |
| **Authentication → Emails** (Templates) | *Confirm signup* and *Reset password* use the **token-hash links** from [`ana-depot-api/dev/supabase/templates/`](../ana-depot-api/dev/supabase/templates) (fr, ht and en) | manual |
| Project Settings → Authentication (SMTP) | a **custom SMTP provider** before launch: Supabase's built-in sender is rate-limited and not meant for production | manual |
| Tokens | asymmetric signing keys (ES256/RS256); legacy HS256 shared-secret projects are **not supported** | manual (Project Settings → JWT Keys) |

What is **not** configured by hand: the application's tables and indexes (Flyway), the staff table (Flyway; filled by §6), and the sign-in screens (they read Supabase's settings at run time, §6.3).
Details and rationale: [docs/authentication.md](docs/authentication.md).

### 5.4 OAuth providers
Each provider needs its own OAuth client at the provider (Google Cloud, Apple Developer, Meta, GitHub…); the full procedure, with Google as the worked example, is in §6.3.

### 5.5 Storage (product images)
Images use **Cloudflare R2**, not Supabase Storage. *Cloudflare dashboard → R2*: create a bucket; create an API token limited to that bucket (*Object Read & Write*); give the bucket a public domain
(custom domain preferred); add a **CORS rule** allowing `PUT` from the storefront origin with the `content-type` header. Put the account id, bucket name, key id, secret and public URL in the API's `R2_*` variables and the public origin in the web's
`VITE_ASSET_ORIGINS`. There are no "storage policies" in Supabase for this project. Details and checklist: [`ana-depot-api/docs/storage-r2.md`](../ana-depot-api/docs/storage-r2.md). *Real R2 has not been verified;* the opt-in test is `R2_TEST_ENABLED=true mvn test -Dtest=R2RealIntegrationTest`.

### 5.6 Migrations
Applied by the API on start-up. To see the state: `select version, description, success from flyway_schema_history order by installed_rank;` with any SQL client connected to the application's database (the table sits in the schema the application uses).

---

## 6. Store Owner Setup

**This section is for the business owner.** It explains, in order, how to get from "the site is online" to "I am signed in to my dashboard". Parts that need a technical person (changing the API's settings) say so, and give the exact steps.
No account is an administrator by default, there is no default password, and **nobody can register as an administrator**: you first create an *ordinary* account, then you give it the `admin` role in your Supabase project.

> **What you need first:** the website is online, the API is running and connected to the same Supabase project, and you can open the Supabase dashboard of that project (you created it, or you have been invited).

> **Administrators are managed in Supabase.** You give someone the `admin`, `manager` or `staff` role in your Supabase project (`app_metadata.roles`) and the store follows when they sign in; removing the role removes their access. There is no variable to set on the API and no database step. Details, and what to do when it does not work: [`ana-depot-api/docs/auth.md`](../ana-depot-api/docs/auth.md#administrators-managed-in-supabase-role-synchronization).

### 6.1 Step 1: create your account

Pick **one** way.

**A. On the website (recommended).** Open `https://<your-site>/auth/sign-up`. Enter your e-mail and a password, then open the verification e-mail and click its link. You can also use **Continue with Google** (or any other provider) if it is enabled (§6.3).
If the page says **"Création de compte fermée / Account creation closed"**, new sign-ups are switched off in Supabase: dashboard → **Authentication → Sign In / Providers → Allow new users to sign up → ON**, or use option B.

**B. In the Supabase dashboard (no e-mail needed).** **Authentication → Users → Add user → Create new user**, enter your e-mail and a password and tick **Auto Confirm User**. Then sign in at `https://<your-site>/auth/login`.

Use the e-mail you will always use for the shop. Do not create a second account later: the administrator is this same account.

### 6.2 Step 2: find your account in Supabase

Dashboard → **Authentication → Users** → click your row (the **User UID** is the account's permanent identifier; you need it only for the SQL in step 4, if you use it).

### 6.3 Step 3 (optional, any time): turn on social sign-in (Google, Apple, Facebook, GitHub, …)

Social sign-in is **code-complete but off until you configure it**: nothing in this repository can switch a provider on for you, because each one needs *your* account at the provider and in Supabase.
The sign-in and sign-up pages are **provider-agnostic**: they show **one card** (e-mail form, a divider "Ou continuer avec / Oswa kontinye ak", then one button per provider) and the same buttons serve sign-in and sign-up (OAuth creates the account of a new person or signs in an existing one). There is no code per provider.

**Which providers appear.** Two inputs decide, and a provider must satisfy both when you use both:
1. **Supabase (run time).** The pages read the project's public settings (`GET <project>/auth/v1/settings`, which lists every provider as enabled or not) and show only providers **enabled and configured in the Supabase dashboard**. No rebuild is needed; an open page picks it up within a minute, a reload at once.
2. **Your list (build time, optional).** `VITE_AUTH_OAUTH_PROVIDERS=google,apple,facebook,github` is an allow-list **and** the display order. Leave it empty to offer every provider Supabase reports as enabled. Changing it needs a new build (it is a `VITE_*` value). If Supabase's settings cannot be read, the list is shown as written. Names the application cannot start (anything outside the Supabase SDK's provider list, e.g. `myspace`) are skipped and logged once, never rendered. Custom OIDC providers can be listed as `custom:<name>` (Supabase does not report them, so the list is the only input for those).
Providers without a dedicated icon (all but Google, Apple, Facebook, GitHub, Microsoft and X) get a lettered mark, so a new provider works by configuration alone.

**Worked example, Google.**

**In Google Cloud** (<https://console.cloud.google.com> → *Google Auth Platform*):
1. *Branding / consent screen*: app name, support e-mail; scopes `openid`, `email`, `profile`. While in *Testing* mode add the Google accounts allowed to sign in.
2. *Clients → Create client → Web application*. **Authorized JavaScript origins:** `https://<your-site>`. **Authorized redirect URIs:** exactly `https://<project-ref>.supabase.co/auth/v1/callback` (the "Callback URL (for OAuth)" shown on Supabase's Google page) and nothing else.
3. Copy the **Client ID** and **Client secret**.

**In Supabase** (dashboard of the same project):
1. **Authentication → Sign In / Providers → Google**: enable, paste the Client ID and Client secret, save. Keep *Skip nonce checks* off. The secret lives **only here**: never in Git, a chat, a Cloudflare variable or any `VITE_*`.
2. **Authentication → URL Configuration**: Site URL `https://<your-site>`; Redirect URLs `https://<your-site>/auth/callback`.

Other providers follow the same pattern (client id/secret created at the provider, entered under *Sign In / Providers → \<provider\>*, the provider's redirect URI set to the same `https://<project-ref>.supabase.co/auth/v1/callback`); each provider's own console has its own steps. To add or remove one: enable/disable it in Supabase (and edit your list if you use one).

**Why Google was not visible before:** the button used to be shown only when a *build* variable (`VITE_AUTH_OAUTH_PROVIDERS=google`) had been set and the site rebuilt, and nothing said so. Enabling Google in Supabase therefore changed nothing, and Google sat in a separate card. The pages now read the project's real settings at run time.
**Order of events** (do not mix the two callbacks): browser → Supabase `/auth/v1/authorize` → **the provider** → **Supabase** `https://<project-ref>.supabase.co/auth/v1/callback` (the URI the provider must allow) → **your site** `https://<your-site>/auth/callback` (the URL Supabase must allow).
*Verified locally (stub and local GoTrue, not a real provider):* the settings are read from a real local GoTrue, buttons hide when a provider is disabled, any provider id enabled in the settings is rendered in the same card and starts Supabase's authorize endpoint with PKCE and the `/auth/callback` address, and the callback/PKCE code exchange works. *Not verified:* a real round trip with Google or any other provider: that needs your provider client and Supabase configuration. After configuring, test each provider on `/auth/login`, then check **Authentication → Users** shows that provider.
Note that if a customer signs up with e-mail and later uses Google with the same address, whether Supabase merges the two identities is a Supabase project setting (*automatic linking*): check it before launch.

### 6.4 Step 4: make your account an administrator

In your Supabase project, give the account the trusted role list `app_metadata.roles = ["admin"]` (`manager` and `staff` are the smaller roles). `app_metadata` can only be changed by you, from the dashboard or SQL Editor; the person can never edit it. In the SQL Editor:
```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"roles": ["admin"]}'::jsonb
where id = '<User UID>';
```
That is all. The next time the account signs in (sign out and in again so the new token carries the role), the API verifies the token, creates the staff membership (**Owner**, the top permission set) and records an audit event. **Nothing is set on the API, nothing is written to its database by hand, and nothing needs a restart.**

To remove administrator access, delete the role (`raw_app_meta_data - 'roles'`): it ends with the person's next token (at most one token lifetime), or at once if the optional webhook is set up (`ana-depot-api/docs/auth.md`).

### 6.5 Step 5: sign in and open the dashboard

1. Go to `https://<your-site>/admin`. This address is permanent, in every language. You can also use the **Administration** link in the footer of every page, or, once signed in as a team member, **Account → Administration** (also in the mobile menu).
2. Not signed in? You are sent to the normal sign-in page and brought back to the administration. There is **one** sign-in for everybody; there is no separate admin login or admin registration.
3. **Second factor.** In production the API requires every team member to verify a second factor (`ANA_STAFF_REQUIRE_MFA`, default on with the `prod` profile). On first sign-in you scan a QR code with an authenticator app (Google Authenticator, Authy, 1Password…) and enter the 6-digit code. The Supabase project must have TOTP enabled (§5.3).
   **Immediately afterwards** create your **recovery codes** (administration → account menu → **Security**) and store them somewhere safe: they are your way back in if you lose your phone.
4. You land on the **dashboard** (`/admin/dashboard`): reservations, payments received, outstanding amounts (HTG and USD apart), with the store-management menu on the left (on a phone: the ☰ button). **Account menu → Se déconnecter** signs you out. Refreshing the page or typing the address directly works.

Customers and signed-out visitors cannot see any of it: `/admin` shows nothing until the server confirms the account is staff.

### 6.6 Step 6: invite colleagues

Colleagues are **not** added by editing the database.
1. In the administration open **Équipe / Team** → create an invitation, choose a **role** (Owner, Manager or Staff) and a note. A one-time code is shown **once** (valid 7 days by default; the API stores only a hash). Copy it.
2. Send it to the colleague by a private channel.
3. The colleague creates their own account (§6.1) or signs in, then opens `https://<your-site>/account/join-team` and enters the code (an invitation link carries it after `#code=`, which browsers never send to a server). They become a team member on their next request and set up their own second factor.
4. In **Équipe** you can switch a member off and on again, and see who has not made recovery codes yet. Nobody can change their own access; the last active Owner cannot be removed.

Roles (fixed): **Owner** (everything, including team and settings), **Manager** (day-to-day operation), **Staff** (counter work). The server decides what each may do (`docs/api.md`, "Roles and permissions").

### 6.7 If access is denied

| What you see | Meaning | What to do |
|---|---|---|
| **"Accès refusé"** showing an e-mail address | You are signed in, but this account is not a team member | 1. Check the e-mail shown is the account you meant to make administrator (if not: **Se connecter avec un autre compte**). 2. In Supabase → **Authentication → Users**, open that e-mail's row: its **app_metadata** must contain `"roles": ["admin"]` (or `manager`/`staff`), not `user_metadata` (§6.4). 3. Sign out and sign in again so the new token carries the role. If you hold an invitation code instead, use **Rejoindre l'équipe** on the same page |
| The role is set but access is still refused | The API did not apply it | Ask the technical person to look in the API log for `Synchronizing user <id> failed` and check that the API verifies tokens of the **same** Supabase project as the website (`ana-depot-api/docs/auth.md`, "Troubleshooting") |
| **"Vérification des autorisations impossible"** | The browser cannot verify the signed-in user's API context (or got an unexpected answer). The backend still authorizes every protected operation | In Network, check `GET https://<API-origin>/api/v1/me`, its status and `X-Correlation-Id`; verify the build-time `VITE_API_BASE_URL`, CSP `connect-src`, exact API CORS origin, and backend token-verification project |
| You are sent back to sign-in with *session expired* | The login expired or was revoked | Sign in again |
| The second-factor screen appears | Normal for team members in production | Enrol or enter your code. Lost your phone: use a recovery code ("I lost my authenticator"); without one, an operator must remove your factor in the Supabase dashboard (Authentication → Users; the exact screen is not verified, see [`auth.md`](../ana-depot-api/docs/auth.md)) |
| "Account creation closed" when you try to sign up | Supabase *Allow new users to sign up* is off | Switch it on, or create the user in the dashboard (§6.1 B) |

There is no "contact an administrator" dead end: the first administrator is created by §6.4, which needs only access to the Supabase dashboard (no API setting, no database step).

### 6.8 Quick reference

| I want to… | Do this |
|---|---|
| Create my account | §6.1 |
| Find my account | Supabase → Authentication → Users → User UID |
| Become the administrator | give the account `app_metadata.roles = ["admin"]` in Supabase (§6.4) |
| Open the dashboard | `/admin` · footer "Administration" · Account → Administration |
| Enable Google (or another provider) | the provider's OAuth client + Supabase → Providers → enable + redirect URLs (§6.3) |
| Enable account creation | Supabase → Authentication → Sign In / Providers → Allow new users to sign up |
| Add staff | Administration → Équipe → invitation code → colleague opens `/account/join-team` |
| Reference for developers | [docs/authentication.md](docs/authentication.md#store-owner-setup), [`ana-depot-api/docs/auth.md`](../ana-depot-api/docs/auth.md#store-owner-setup) |

---

## 7. Application usage

Only features that exist are listed.

### Customer
- **Browse and search:** `/products` (filters: category, currency, price range for a chosen currency, wholesale; sort), `/search?q=…` (PostgreSQL full-text search, accent-insensitive), product pages with variants and price tiers.
- **Pricing and currency:** each product shows one price per currency it is sold in (HTG, USD or both), always with the ISO code. Choose the quantity: the price that applies and the next wholesale tier are shown. The cart keeps one total per currency. The server re-prices every line when the reservation is sent.
- **Reserve:** `/cart` → `/reserve` (contact, pickup and payment choice, review; terms must be accepted). Accounts are optional. A confirmation page gives the **reference**.
- **Track:** `/reservations` with the reference **and** phone (or your account's list at `/account/reservations`). Statuses: pending → accepted → ready for pickup → collected, or rejected/cancelled/expired. You can cancel until the store prepares it.
- **Local pickup:** the store's address, hours and instructions come from the pickup settings the store enters; nothing is invented. A "ready" reservation is held for a number of days, with a reminder, then expires. While pickup is **disabled**, the site shows only the owner's "unavailable" message: no address, no instructions, and pickup is never presented as available.
- **Offline:** product and category pages already visited stay readable for up to 24 hours without a connection, clearly marked as saved data; availability then reads "not checked", and ordering, tracking and paying need a connection (`docs/pwa.md`).

### Administrator (`/admin`)
- **Dashboard:** counts and money per currency, items that need attention.
- **Products, categories, inventory:** guided product form (category → basics → images → attributes → variants → prices per currency → wholesale tiers → stock → review; save draft or publish); stock add/reduce/recount with a reason and a movement history.
- **Reservations:** search and filter; open one to accept, reject (reason), mark ready, record a payment (per currency; refused above the balance), collect (needs fully paid; deducts stock once), cancel, expire, add notes, change pickup, read the history. Another person's concurrent change is detected, never overwritten.
- **Store settings:** pickup details and hold period; only decided settings are editable, the rest says "not configured".
  **Store phone and e-mail are private by default:** the team sees them, the public site does not. To publish them as the shop's public contact, the owner must approve it and the API operator sets `ANA_PICKUP_PUBLIC_CONTACT=true` on the API (`../ana-depot-api/docs/api.md`, "Contact privacy"). There is no separate "public phone" field yet.
- **Customer requests:** customers are read from reservations; guests can be corrected in place, registered customers are read-only. Customer-visible notes are written in the customer's language. Failed or pending notification e-mails can be reviewed and resent (*Notifications*).
- **Team and security:** invitations, roles, second factor and recovery codes (§6).

## 8. Testing

All commands from `ana-depot-web` unless stated. Everything marked **local** needs no external service beyond what is named.

> **Browser acceptance suite (Chromium):** `npm run test:e2e:chromium`. It authenticates against the **hosted Supabase test project** (no local Supabase), runs the real API on a dedicated local database, and writes a computed report. `npm run e2e:preflight` lists what is configured and what blocks which scenarios. Setup, variables, safety rules and known limits: [`docs/e2e.md`](docs/e2e.md). The Supabase-local rows below are the older, optional auth-wiring suites.

| Kind | Command | Needs |
|---|---|---|
| **Unit** (pure logic, mocked Supabase/fetch, static guards) | `npm test` | nothing |
| **Type checking** | `npm run typecheck` | nothing |
| **Linting** | `npm run lint` | nothing |
| **Architecture guard** | `npm run check:architecture` (no Next.js, direct API origin only, no relative `/api`, no secret in client config, static host only) | nothing |
| **Production build** | `npm run build`, then `npm run check:bundle-secrets` (scans `dist/`, source maps included) | env vars of §4.6 |
| **Static host smoke** | `npm run serve:static`, then `node scripts/cf-smoke.mjs http://127.0.0.1:4173 --api=<VITE_API_BASE_URL>` (deep links, real 404s, `/api/*` 404, headers, caching) | a build |
| **Browser, SPA suites (Playwright Test)** | `npm run test:e2e:spa` (routing and redirects in both languages, every API request goes to the API origin, SEO heads, security headers, service worker, axe WCAG A/AA); backend stubbed at the API origin | a build served by `npm run serve:static`, `npx playwright install chromium` |
| **Browser, real development API** | `E2E_REAL_DEV=1 npx playwright test --project=real-dev-api` (no stubs; see the file header for the HTTPS host mapping) | network access to the dev API and Supabase |
| **Browser, stub stack** | `npm run e2e:stub`, `npm run e2e:admin-entry`, `npm run e2e:unavailable` | a build, Chromium, `WEB_URL` (see each file's header); the stub (`e2e/stub-supabase/stub.mjs`) is a **fake** Supabase + `/me` |
| **Browser, real local Supabase** | `npm run e2e:auth-flows`, `npm run e2e:oauth` | local Supabase + Mailpit, `node e2e/real-supabase/stub-api.mjs` |
| **Application context** | `npm run e2e:app-context` | local Supabase + Mailpit + the real API (`e2e/real-supabase/app-context.mjs`); not a hosted project |
| **Browser, real local stack** (Supabase + the real API + MinIO) | `npm run e2e:real`, `e2e:storefront`, `e2e:admin`, `e2e:roles`, `e2e:cancel`, `e2e:notifications`, `e2e:a11y` | see `e2e/storefront/README.md`, `e2e/admin/README.md` |
| MFA / team | `npm run e2e:team` | the API started with `ANA_STAFF_REQUIRE_MFA=true` (the other suites need it off) |
| PWA | `npm run e2e:pwa`, `npm run e2e:pwa-update` | production build, Chromium |
| **API unit + integration** | `cd ../ana-depot-api && mvn test` | **Docker** (Testcontainers starts PostgreSQL and MinIO) |
| Opt-in against real services | `R2_TEST_ENABLED=true mvn test -Dtest=R2RealIntegrationTest`; `npm run e2e:stripe-real` (fake Stripe) | credentials of a **test** bucket / account |

Safety: browser suites that **write** data refuse to run unless every URL is explicitly named and loopback (`scripts/e2e-target-guard.mjs`). Never point them at a real store.

Example, stub-stack run (exercises the administration entry point, provider buttons (any provider, one card), closed sign-up, e-mail registration, locale routes):
```bash
VITE_SUPABASE_URL=http://127.0.0.1:54399 VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_stubstubstubstub1234 VITE_ALLOW_LOOPBACK_HTTP_API=true VITE_API_BASE_URL=http://127.0.0.1:54399 npm run build
node e2e/stub-supabase/stub.mjs &
npm run serve:e2e &      # the static build on http://127.0.0.1:3100 (wrangler static assets)
WEB_URL=http://127.0.0.1:3100 npm run e2e:admin-entry
```
**What is not covered by any test:** a signed-in journey against hosted Supabase (no test identities configured: `npm run e2e:preflight`), a real Google round trip, real R2, a real Cloudflare deployment of the static build, real Stripe, a physical phone for the PWA. The migration report lists exactly what was verified: [`docs/migration/report.md`](docs/migration/report.md).

## 9. Deployment

The web app is a **static site**: `npm run build` produces `dist/`, which any static host can serve if it supports the generated `_redirects` and `_headers` rules. The documented host is
Cloudflare Workers **static assets** (no Worker script). Full guide, verification and **rollback**: [docs/deployment.md](docs/deployment.md). The API pipeline is
[`ana-depot-api/docs/deployment/github-actions-dev.md`](../ana-depot-api/docs/deployment/github-actions-dev.md).

### Web app (Cloudflare static assets)
- **Build command:** `npm ci && npm run build` with the **build** variables of §4.6 (they are inlined at build time; changing one needs a rebuild). **Deploy command:** `npm run cf:deploy:dev` (Worker `ana-depot-web-spa-dev`, `wrangler.dev.jsonc`) or `npm run cf:deploy:prod` (Worker `ana-depot-web-spa`, `wrangler.jsonc`). Root directory `/`, Node 24. These are NEW Workers next to the previous OpenNext ones (`ana-depot-web-dev`, `ana-depot-web`), so a deploy never overwrites the running site; the custom domain moves only after verification (docs/deployment.md).
- **Variables:** `VITE_API_BASE_URL` (the API origin of THAT environment; the API must allow the exact site origin in `ANA_CORS_ALLOWED_ORIGINS`), `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`, `VITE_ASSET_ORIGINS`, and `SECURITY_HTTPS_ONLY=true`. Nothing else: the site never needs a Supabase secret, database, R2 or Stripe credential, and there are no runtime variables or bindings.
  The production API origin is not defined in this repository; do not use the DEV origin for production.
- **Cloudflare resources:** none besides the static-assets Worker itself (the previous R2 cache bucket and Durable Objects of the OpenNext deployment are no longer used; see docs/deployment.md before deleting them).
- **Domain and redirect URLs:** the same origin must appear in `VITE_SITE_URL`, Supabase *Site URL* + *Redirect URLs* (§5.3) and the API's CORS allow-list.

### API (container)
`docker build -t ana-depot-api .` produces a non-root image; **no secret is baked in**. The documented target is the Azure Container App `ana-depot-api-dev`: pushes to `main` run the tests, build the image tagged with the commit SHA and update the app (OIDC, no stored credentials). Configuration lives in the Container App's environment and secrets (templates: [`docs/staging/`](../ana-depot-api/docs/staging)). Run with `SPRING_PROFILES_ACTIVE=prod`; **it refuses to start** when the database, token issuer or required settings are missing, and requires staff second factor unless you opt out. Probes: liveness `/actuator/health/liveness`, readiness `/actuator/health/readiness`.
**A production environment has not been defined or deployed in these documents**; the pipeline described is for the dev app.

### PWA, service worker and caches
The service worker (`/sw.js`) is generated per build and named `ana-<PWA_VERSION>-…`; by default each build gets a new version, and the old caches are deleted when the new worker activates. Updates are **silent**: the new worker waits, and the page reloads once onto it at a safe moment (page change, background tab, idle) and **never** over unsaved work, an upload, a write in flight, or on reserve/tracking/auth pages. Private pages (admin, account, auth) are never cached. Details: [docs/pwa.md](docs/pwa.md).
Cache layers to know when "I deployed but see the old site": the browser's service-worker cache (above) and Cloudflare's static-asset cache (`/assets/*` is immutable and content-hashed, so it never goes stale; HTML and `/sw.js` are revalidated on every load). There is no server-side page or data cache any more: catalog data is always read live from the API by the browser.

### Verify a deployment
1. The build is green (it refuses an invalid API origin or a secret key); the API's *Verify the new revision* step passes (readiness `UP`).
2. `node scripts/cf-smoke.mjs https://<site> --api=https://<api>` (read-only: every route, real 404s, `/api/*` is a 404 on the site, headers, cache policy).
3. `node ../ana-depot-api/dev/staging/probe.mjs --web https://<site> --api https://<api>` (TLS, HSTS, CSP, CORS, 401s, no secrets in public JS).
4. In a browser: `/` loads in each language, `/auth/login` shows the sign-in form (and the OAuth providers you enabled), `/admin` redirects a signed-out visitor to sign-in, a team member reaches the dashboard.
5. `https://<site>/sw.js` contains the version of the new build; reload twice and confirm the old tab updates.

### Roll back
- **Web:** within the static site, Cloudflare → Workers & Pages → `ana-depot-web-spa` → **Deployments** → roll back to a previous version (static versions are complete and self-contained). Back to the previous OpenNext site: move the custom domain back to the untouched `ana-depot-web` Worker (docs/deployment.md, "Rollback").
- **API:** deploy the previous image: `az containerapp update -n <app> -g <rg> --image <registry>/ana-depot-api:<old-sha>`. Database migrations are **not** rolled back: check the migrations between the two versions first.
- **Supabase settings** have no rollback: note the old value before changing a provider or redirect URL.

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| **The web app fails to start/build** with "Refusing to build: … key_is_secret" | a secret/service-role key was put in the public key variable | use the **publishable** key (§5.1) |
| Web build fails or pages show "unavailable" for sign-in | `VITE_SUPABASE_URL`/key missing or malformed; every auth screen then says the connection is unavailable and `/admin` is denied | fix `.env.local`, restart `npm run dev` (rebuild in production) |
| `npm run dev`: the page does not change after editing `.env.local` | env files are read at start | restart the dev server |
| **Supabase connection fails** (sign-in error "Impossible de joindre le service de connexion") | wrong project URL, project paused, network | open `<VITE_SUPABASE_URL>/auth/v1/settings` in a browser: it should return JSON |
| API does not start: *datasource* errors | wrong `SPRING_DATASOURCE_*`, database not running (`docker compose up -d postgres`), pooler on port 6543 | see [`docs/database-providers.md`](../ana-depot-api/docs/database-providers.md) |
| Every API call is 401 | the API does not know your Supabase project | set `SUPABASE_URL` / `SUPABASE_JWT_ISSUER` (exact `https://<ref>.supabase.co/auth/v1`) |
| **A social sign-in button (e.g. Google) does not appear** | the provider is not enabled in Supabase (the page follows Supabase), or it is missing from / misspelled in `VITE_AUTH_OAUTH_PROVIDERS` (if you use that list; an unsupported name is logged once in the browser console as "cannot start … will ignore"), or the settings are cached in the open tab (≤ 60 s), or Supabase was unreachable | Supabase → Authentication → Sign In / Providers → enable the provider; reload after a minute. Check `<supabase-url>/auth/v1/settings` shows `"<provider>":true`; if you set the list, include the provider and rebuild |
| **OAuth redirect error** (`redirect_uri_mismatch` from Google, or a Supabase "redirect URL not allowed" page, or `/auth/error?reason=oauth`) | the provider's *authorized redirect URI* (e.g. Google's) is not exactly `https://<ref>.supabase.co/auth/v1/callback`, or the site's `/auth/callback` is not in Supabase *Redirect URLs*, or Site URL is wrong | fix those two lists (§6.3); they are different URLs for different hops |
| Verification e-mail never arrives / link says invalid | built-in sender limits or no SMTP; templates not the token-hash ones; link opened in another browser for a PKCE flow | configure SMTP and the templates (§5.3); locally read Mailpit |
| **A customer cannot open the administration** | correct: customers are denied | the account must be provisioned (§6.4) or hold an invitation code |
| **First administrator provisioning fails** | value is an e-mail, not a UUID; the API was not restarted; staff table already non-empty; the account was created in a different Supabase project than the API trusts | follow §6.4 *Check that it worked* and §6.7 |
| Admin shows "Vérification des autorisations impossible" | The browser could not load `/api/v1/me` from the configured API | check the direct API request in Network, the build-time API origin, CSP/CORS, token validity, and correlate the request ID with API logs |
| **Database migration fails** at API start | the application role does not own the tables, a pooler in transaction mode, or a manually edited schema (`ddl-auto=validate`) | use a direct (non-transaction-pooled) connection and the owning role (`docs/database-providers.md`); never edit tables by hand |
| **Application does not update after deployment** | the build did not finish or used old build variables; `VITE_*` changed without a rebuild | check the build log, trigger a new build and deploy, then reload (the service worker moves open tabs at the next safe moment) |
| **API calls fail with a CORS error in the browser** | the site origin is not in the API's `ANA_CORS_ALLOWED_ORIGINS`, or `VITE_API_BASE_URL` names another environment's API | add the exact site origin to the API (never a proxy, never `*`), or rebuild with the right `VITE_API_BASE_URL`; Network shows the request going to the API origin |
| **A blank page that says the configuration is invalid** | `VITE_API_BASE_URL` missing or invalid in a dev build (a production build refuses to build instead) | set it in `.env.local` to an origin like `https://api.example.com` |
| **PWA shows an old version** | the new service worker is waiting until a safe moment | navigate to another page, or close all tabs of the site and reopen; DevTools → Application → Service Workers → *Unregister* / *Clear storage* for a stuck device. Reserve/tracking/auth pages are intentionally never auto-reloaded |
| Images do not load or uploads fail | `R2_*` incomplete (uploads disabled by design), CORS rule on the bucket missing, `VITE_ASSET_ORIGINS` not set to the public origin | `docs/storage-r2.md` |
| Reservation cannot be sent | Order terms are not published or the API could not return store policies; pickup is not configured | configure terms and pickup in Store settings; retry the policies request |

## 11. Documentation map

| Topic | Document |
|---|---|
| Authentication, sign-in screens, Supabase UI blocks, owner setup (developer view) | [docs/authentication.md](docs/authentication.md) |
| Authorization, staff provisioning, roles, MFA, recovery | [`ana-depot-api/docs/auth.md`](../ana-depot-api/docs/auth.md) |
| Deployment (static hosting, verification, rollback) | [docs/deployment.md](docs/deployment.md) |
| Next.js → Vite migration (audit, decisions, verification report) | [docs/migration/](docs/migration/) |
| API deployment (Azure, GitHub Actions) and staging runbook | [`github-actions-dev.md`](../ana-depot-api/docs/deployment/github-actions-dev.md), [`docs/staging/`](../ana-depot-api/docs/staging/README.md) |
| PWA and updates | [docs/pwa.md](docs/pwa.md) |
| Architecture of the API | [`ana-depot-api/docs/architecture.md`](../ana-depot-api/docs/architecture.md), ADRs in `ana-depot-api/docs/adr/` |
| Database, migrations, providers | [`database.md`](../ana-depot-api/docs/database.md), [`database-providers.md`](../ana-depot-api/docs/database-providers.md), [`supabase-database.md`](../ana-depot-api/docs/supabase-database.md) (only if you host the database on Supabase) |
| API contract | [`ana-depot-api/docs/api.md`](../ana-depot-api/docs/api.md) |
| Storefront and admin integration | [docs/storefront-integration.md](docs/storefront-integration.md), [docs/admin-integration.md](docs/admin-integration.md) |
| Product model (catalog, pricing, stock, money) | [docs/product-model.md](docs/product-model.md) |
| Reservation, currency, pickup, legal pages, how to read a test report | [docs/product-rules.md](docs/product-rules.md) |
| Open business decisions | [`ana-depot-api/docs/decisions.md`](../ana-depot-api/docs/decisions.md) |
| Design system, SEO | [docs/design-system.md](docs/design-system.md), [docs/seo.md](docs/seo.md) |
| Local Supabase stack | [`ana-depot-api/docs/local-supabase.md`](../ana-depot-api/docs/local-supabase.md) |
| Security controls and hardening checklist | [`ana-depot-api/docs/security.md`](../ana-depot-api/docs/security.md) |

Contributor rules for AI-assisted work are in [CLAUDE.md](CLAUDE.md).
