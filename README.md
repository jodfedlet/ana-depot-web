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

**Ana Dépôt** is an online storefront for **one seller** of **physical, general-merchandise products** (retail and wholesale from the same catalog). It is **reservation-first** and
**local pickup only**: there is no delivery.

- **Who it serves:** customers who browse and reserve online, and the store's team who run the shop from the administration. Launch market: Haiti.
- **How a sale works:** the customer reserves online (no account needed) → the store reviews it (accept or reject) → the store marks it *ready for pickup* → the customer comes to the
  store, pays **cash at pickup** (or online with hosted Stripe Checkout once the store has configured it; **off by default**) → the store marks it collected. MonCash and NatCash are shown as "coming soon" and cannot be chosen.
- **Languages:** French (`/fr`, the default) and Haitian Creole (`/ht`). Haitian Creole text has not yet been reviewed by a native speaker.
- **Currencies:** **HTG and USD**. A product can have a price in each. There is **no exchange rate and no conversion anywhere**: amounts in different currencies are never added or compared; totals are kept per currency.

| Customers can | The administration (team members) can |
|---|---|
| browse and search the catalog, filter by category and currency, see wholesale price tiers | manage categories (with their attributes), products (draft → publish, images, variants, per-currency prices and wholesale tiers) |
| keep a cart on their device | see and adjust stock (add, reduce, recount with a reason) |
| reserve as a guest in three steps, optionally with an account | review reservations: accept, reject, mark ready, record payments, collect, cancel, expire, add notes |
| track a reservation (reference + phone, or from their account) and cancel it before the store prepares it | read customers (derived from reservations) and reports per currency |
| create an account (optional), sign in with e-mail or with any OAuth provider the store enables (Google, Apple, Facebook, GitHub…), recover a password | set pickup details (address, hours, hold period, instructions), see notification outcomes |
| install the site as an app and browse recently seen pages offline | invite colleagues with one-time codes, with three fixed roles (Owner, Manager, Staff), and protect sign-in with a second factor |

The product rules (catalog attributes, per-currency pricing, stock, money contract) are in [docs/product-model.md](docs/product-model.md); the open business decisions and their status are in
[`ana-depot-api/docs/decisions.md`](../ana-depot-api/docs/decisions.md).

## 2. Architecture and technology stack

Only technologies that are actually used:

| Layer | Technology |
|---|---|
| Web app (storefront **and** administration, one Next.js app) | **Next.js 16.4.6** (App Router), **React 19.3.0**, TypeScript (strict), Tailwind CSS 4.3, `lucide-react`, Radix UI primitives |
| Authentication UI | The official **Supabase UI Library** blocks `password-based-auth-nextjs` and `social-auth-nextjs`, copied as source into `src/components/auth-block/` (no custom login/sign-up/recovery forms) |
| Authentication client | `@supabase/supabase-js` 2.x, `@supabase/ssr` (cookie sessions, PKCE) |
| Backend ([`ana-depot-api`](../ana-depot-api)) | **Spring Boot 4.1.2**, **Java 25**, Maven, Spring Data JPA, Flyway (schema migrations V1…V20), Hibernate in `validate` mode |
| Database | **PostgreSQL 14+ on any standard host** (Azure, AWS RDS, Supabase-hosted, self-hosted…). The database is **independent of Supabase** (ADR 0016): the API connects over plain JDBC, uses no Supabase API, role or extension, and is tested on plain PostgreSQL 14–18. Plain PostgreSQL 17 locally |
| Identity | **Supabase Auth, and only that** (users, sign-in, OAuth providers, MFA, auth e-mails). The API only *verifies* Supabase JWTs (ES256/RS256 through the project's JWKS); it never sees passwords and holds no Supabase secret key |
| Product images | **Cloudflare R2** (S3 API, presigned uploads); **MinIO** stands in locally. Supabase Storage is deliberately not used |
| Online payment (optional, off by default) | **Stripe Checkout** (hosted page), webhooks to the API |
| E-mail to customers | SMTP from the API (`ANA_MAIL_*`); `log` mode writes files instead in development |
| Web hosting | **Cloudflare Workers** through the **OpenNext adapter** (`@opennextjs/cloudflare`), built by Workers Builds from GitHub |
| API hosting | A container image (`ana-depot-api/Dockerfile`); the documented target is an **Azure Container App** deployed by a GitHub Actions workflow (dev). Any container host works |
| Installable app | A hand-written service worker and web manifest (PWA) |
| Tests | Vitest (unit), Playwright-driven Chromium scripts (`e2e/`), JUnit + Testcontainers (API) |

```
                         ┌────────────────────────── visitor's browser ───────────────────────────┐
                         │  Storefront (/fr, /ht)        Administration (/fr/admin, /ht/admin)     │
                         │  one Next.js app · service worker (PWA) · cart in localStorage          │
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
   Next.js server: GET /api/v1/me         │ prices, payments, audit      │◄──┤ Checkout + webhook │
   (admin gate, account gate)             └──────────────┬───────────────┘   └────────────────────┘
   and GET /auth/v1/settings                             │ JDBC                ┌────────────────────┐
   (which sign-in methods exist)                         ▼                     │ SMTP provider      │
                                          ┌──────────────────────────────┐ ──► │ customer e-mails   │
                                          │ PostgreSQL (any provider)    │     └────────────────────┘
                                          │ business data + staff_members│
                                          └──────────────────────────────┘
```

Two rules shape everything:

- **Identity is not authorization.** Supabase says *who* someone is. Only a row in the backend's `staff_members` table makes them staff. A customer account is never staff, and nothing in a token's
  metadata can grant access. The administration is checked **on the server** (`/admin` renders nothing for anyone the API does not confirm as staff) and again by the API on every `/api/v1/admin/**` call.
- **The backend owns the application context.** After sign-in the web app calls `GET /api/v1/me` and shows the profile, the preferred currency and the account status from that answer. Preferences live in the API database (`user_accounts`), not in Supabase. A suspended account is refused by the API on the next request; hiding a button is not the protection.
- **The backend is the rule engine.** The web app never computes prices, stock or statuses; it displays what the API answers. A preferred currency only chooses which of a product's own prices (HTG or USD) is shown first. Prices are never converted.

### Repository structure

The project is **two separate Git repositories**, to be cloned side by side (the web docs link to `../ana-depot-api`):

```
ana-depot/                       (a plain folder of your choice)
├── ana-depot-web/               this repository
│   ├── src/app/[locale]/        every page lives under /fr or /ht   ((store)/ = customer site, admin/ = administration)
│   ├── src/features/            screens per area (catalog, cart, reservations, account, admin, ...)
│   ├── src/components/          ui primitives, layout, auth-block/ (the Supabase UI blocks)
│   ├── src/lib/                 pure logic: api/ (typed client), auth/, admin/, catalog/, pwa/, security/
│   ├── src/i18n/                dictionaries (fr, ht) and helpers
│   ├── src/proxy.ts             locale redirect + session refresh (NOT an authorization layer)
│   ├── e2e/                     browser suites;  scripts/  build guards and smoke tools
│   ├── docs/                    authentication, deployment, PWA, SEO, design system, integration guides
│   └── wrangler*.jsonc          Cloudflare Worker configuration (production and development)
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
| Chromium (Playwright's) | any recent | only for the browser suites in `e2e/`. They look in `~/.cache/ms-playwright`; `CHROMIUM_PATH=/path/to/chrome` overrides |
| Wrangler | installed by `npm install` (`devDependency`) | only for `npm run cf:preview` and deployments |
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
$EDITOR .env      # set SPRING_DATASOURCE_PASSWORD (any strong value) and, for local sign-in, the two lines below
#   SUPABASE_URL=http://127.0.0.1:54321
#   SUPABASE_JWT_ISSUER=http://127.0.0.1:54321/auth/v1
#   ANA_CORS_ALLOWED_ORIGINS=http://127.0.0.1:3000
#   ANA_TERMS_VERSION=2026-01          # any label; the web's NEXT_PUBLIC_TERMS_VERSION must be identical
set -a; source .env; set +a              # Spring does not read .env itself
docker compose up -d postgres
SPRING_PROFILES_ACTIVE=local mvn spring-boot:run     # Flyway creates the schema on start-up
curl localhost:8080/actuator/health                  # {"status":"UP"}
```
**Database migrations** are applied automatically by the API at every start (Flyway, `src/main/resources/db/migration`); there is no separate step. Hibernate only validates that the entities match the schema.
`.env.example` contains `<placeholder>` values for every setting: **replace each one you keep with a real value and delete or empty the others** (a line such as `R2_ACCOUNT_ID=<cloudflare-account-id>` breaks `source .env`, and a half-filled `R2_*` group is logged as an error). Leaving all `R2_*` empty keeps image uploads disabled; the API says so rather than failing silently.

### 4.4 Configure and start the web app

```bash
cd ../ana-depot-web
cp .env.example .env.local
```
Fill `.env.local` (full reference in §4.5):
```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<the publishable key printed by `supabase status`>
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
NEXT_PUBLIC_TERMS_VERSION=2026-01
```
```bash
npm run dev          # http://127.0.0.1:3000 (redirects to /fr)
```
**Open the site as `http://127.0.0.1:3000`, not `localhost:3000`:** the local Supabase redirect allow-list (`dev/supabase/config.toml`) names `127.0.0.1:3000` and `localhost:3100`/`127.0.0.1:3100`.

### 4.5 Verify the storefront

1. `http://127.0.0.1:3000` redirects to `/fr`; `/ht` shows the Creole version.
2. The home page and `/fr/products` load (an empty catalog says so; products appear once the store creates them, §7).
3. `/fr/auth/sign-up` shows the account form. Create an account, open Mailpit (<http://127.0.0.1:54324>), click the verification link, sign in.
4. `/fr/admin` shows **"Accès refusé"** for that account. That is correct: the account is a customer until it is provisioned as the administrator (§6).

### 4.6 Environment variable reference

**Web app** (`.env.local` locally; *Build variables* on Cloudflare). `NEXT_PUBLIC_*` values are **inlined at build time**: after changing one, rebuild. Every value below is public by design; the web app needs **no secret**.

| Variable | Purpose | Required | Example (safe) | Where to get it |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | **yes** | `https://abcd1234.supabase.co`, local `http://127.0.0.1:54321` | Supabase dashboard → Project Settings → API (or *Connect*) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`) | the project's **public** key. The build refuses a secret/service-role key | **yes** | `sb_publishable_…` | same page → API Keys → *Publishable key* |
| `NEXT_PUBLIC_API_BASE_URL` | public URL of the API, no trailing slash. The browser calls it directly | **yes** | `https://api.example.com`, local `http://localhost:8080` | where you host the API |
| `NEXT_PUBLIC_TERMS_VERSION` | label of the reservation terms in force; **must equal the API's `ANA_TERMS_VERSION`**. Empty = reservations cannot be sent | **yes** (to take reservations) | `2026-01` | decided by the business |
| `NEXT_PUBLIC_TERMS_URL` | where the terms are published (`/info/terms` or an https URL) | no | `/info/terms` | |
| `NEXT_PUBLIC_SITE_URL` | public https origin: canonical URLs, sitemap, robots | **yes** in production | `https://www.example.com` | your domain |
| `NEXT_PUBLIC_ASSET_ORIGINS` | origin(s) product images come from; becomes the CSP `img-src` | **yes** in production | `https://images.example.com`, local MinIO `http://127.0.0.1:9000` | the R2 public domain |
| `SECURITY_HTTPS_ONLY` | `true` = HSTS, `upgrade-insecure-requests`, `Secure` auth cookies | **yes** in production (HTTPS only) | `true` | leave unset for plain-http local runs |
| `SECURITY_CSP_REPORT_ONLY` | `true` = observe the CSP without blocking | no | `true` | |
| `API_BASE_URL` | server-only API address if different from the public one (e.g. internal network) | no | `http://api.internal:8080` | runtime variable |
| `AUTH_SETTINGS_TTL_SECONDS` | how long the server remembers which sign-in methods Supabase offers. Default 60; `0` = every request | no | `60` | |
| `NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS` | **optional allow-list and order** of the OAuth providers offered, comma-separated Supabase identifiers (`google,apple,facebook,github,azure`…; `microsoft` is read as `azure`; unsupported names are ignored and logged). Empty = offer every provider the Supabase project reports as enabled (§6.3). Providers not enabled in Supabase are never shown. **Build-time** | no | `google,apple` | |
| `PWA_VERSION` | pin the service-worker cache name (default: one per build) | no | `2026-11-29` | |
| `NEXT_PUBLIC_CHECKOUT_TEST_ORIGIN` | tests only (fake Stripe). Never set | no | | |

**API** (`ana-depot-api/.env` locally; secrets/variables of the container host in production). Complete list with comments: [`.env.example`](../ana-depot-api/.env.example),
[`docs/staging/api.staging.env.template`](../ana-depot-api/docs/staging/api.staging.env.template), `application.yaml`.

| Variable | Purpose | Required | Where to get it |
|---|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `local` (development) or `prod` (production; **refuses to start** if required settings are missing) | yes | |
| `SPRING_DATASOURCE_URL`, `_USERNAME`, `_PASSWORD` | the PostgreSQL connection (JDBC). *Secret* | yes (`local` profile supplies URL/user) | your PostgreSQL provider's connection string ([`database-providers.md`](../ana-depot-api/docs/database-providers.md); behind a transaction pooler Flyway needs its own direct connection) |
| `SUPABASE_URL` / `SUPABASE_JWT_ISSUER` | where tokens are verified (`<url>/auth/v1`). With both empty **every token is rejected** | yes | Supabase → Project Settings → API |
| `SUPABASE_JWKS_URL`, `SUPABASE_JWT_AUDIENCE` | optional key-set URL override; audience default `authenticated` | no | |
| `ANA_BOOTSTRAP_ADMIN_SUBJECT` | Supabase user id of the first administrator; used once (§6.4) | only for first setup | Supabase → Authentication → Users → *User UID* |
| `ANA_STAFF_REQUIRE_MFA` | staff need a second factor. **Default `true` in profile `prod`**, `false` otherwise | no | |
| `ANA_CORS_ALLOWED_ORIGINS` | exact storefront origin(s), comma-separated, no wildcard | **yes** | your storefront URL |
| `ANA_TERMS_VERSION` | must equal the web's `NEXT_PUBLIC_TERMS_VERSION` | yes | |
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
| **Authentication → URL Configuration** | **Site URL** = your site origin; **Redirect URLs** = `https://<origin>/fr/auth/callback` and `https://<origin>/ht/auth/callback` (plus `http://127.0.0.1:3000/...` if a dev app uses this project). The `?next=` query is not part of the match | manual |
| **Authentication → Emails** (Templates) | *Confirm signup* and *Reset password* use the **token-hash links** from [`ana-depot-api/dev/supabase/templates/`](../ana-depot-api/dev/supabase/templates) (bilingual fr/ht) | manual |
| Project Settings → Authentication (SMTP) | a **custom SMTP provider** before launch: Supabase's built-in sender is rate-limited and not meant for production | manual |
| Tokens | asymmetric signing keys (ES256/RS256); legacy HS256 shared-secret projects are **not supported** | manual (Project Settings → JWT Keys) |

What is **not** configured by hand: the application's tables and indexes (Flyway), the staff table (Flyway; filled by §6), and the sign-in screens (they read Supabase's settings at run time, §6.3).
Details and rationale: [docs/authentication.md](docs/authentication.md).

### 5.4 OAuth providers
Each provider needs its own OAuth client at the provider (Google Cloud, Apple Developer, Meta, GitHub…); the full procedure, with Google as the worked example, is in §6.3.

### 5.5 Storage (product images)
Images use **Cloudflare R2**, not Supabase Storage. *Cloudflare dashboard → R2*: create a bucket; create an API token limited to that bucket (*Object Read & Write*); give the bucket a public domain
(custom domain preferred); add a **CORS rule** allowing `PUT` from the storefront origin with the `content-type` header. Put the account id, bucket name, key id, secret and public URL in the API's `R2_*` variables and the public origin in the web's
`NEXT_PUBLIC_ASSET_ORIGINS`. There are no "storage policies" in Supabase for this project. Details and checklist: [`ana-depot-api/docs/storage-r2.md`](../ana-depot-api/docs/storage-r2.md). *Real R2 has not been verified;* the opt-in test is `R2_TEST_ENABLED=true mvn test -Dtest=R2RealIntegrationTest`.

### 5.6 Migrations
Applied by the API on start-up. To see the state: `select version, description, success from flyway_schema_history order by installed_rank;` with any SQL client connected to the application's database (the table sits in the schema the application uses).

---

## 6. Store Owner Setup

**This section is for the business owner.** It explains, in order, how to get from "the site is online" to "I am signed in to my dashboard". Parts that need a technical person (changing the API's settings) say so, and give the exact steps.
No account is an administrator by default, there is no default password, and **nobody can register as an administrator**: you first create an *ordinary* account, then you are *named* administrator once.

> **What you need first:** the website is online, the API is running and connected to the same Supabase project, and you can open the Supabase dashboard of that project (you created it, or you have been invited).

### 6.1 Step 1: create your account

Pick **one** way.

**A. On the website (recommended).** Open `https://<your-site>/fr/auth/sign-up` (or `/ht/auth/sign-up`). Enter your e-mail and a password, then open the verification e-mail and click its link. You can also use **Continue with Google** (or any other provider) if it is enabled (§6.3).
If the page says **"Création de compte fermée / Account creation closed"**, new sign-ups are switched off in Supabase: dashboard → **Authentication → Sign In / Providers → Allow new users to sign up → ON**, or use option B.

**B. In the Supabase dashboard (no e-mail needed).** **Authentication → Users → Add user → Create new user**, enter your e-mail and a password and tick **Auto Confirm User**. Then sign in at `https://<your-site>/fr/auth/login`.

Use the e-mail you will always use for the shop. Do not create a second account later: the administrator is this same account.

### 6.2 Step 2: find your account ID

Your *account ID* (a UUID such as `3f1c2a52-8d2e-4a43-9f0e-5b2f6c1d7a10`) identifies you to the shop. Two ways to get it:

- **From the website.** Sign in, then open `https://<your-site>/fr/admin`. Because you are not yet an administrator the page says **"Accès refusé"** and, below, shows **"Identifiant de votre compte"** with a **Copy** button. (This page only ever shows *your own* ID.)
- **From Supabase.** Dashboard → **Authentication → Users** → click your row → **User UID**.

### 6.3 Step 3 (optional, any time): turn on social sign-in (Google, Apple, Facebook, GitHub, …)

Social sign-in is **code-complete but off until you configure it**: nothing in this repository can switch a provider on for you, because each one needs *your* account at the provider and in Supabase.
The sign-in and sign-up pages are **provider-agnostic**: they show **one card** (e-mail form, a divider "Ou continuer avec / Oswa kontinye ak", then one button per provider) and the same buttons serve sign-in and sign-up (OAuth creates the account of a new person or signs in an existing one). There is no code per provider.

**Which providers appear.** Two inputs decide, and a provider must satisfy both when you use both:
1. **Supabase (run time).** The pages read the project's public settings (`GET <project>/auth/v1/settings`, which lists every provider as enabled or not) and show only providers **enabled and configured in the Supabase dashboard**. No rebuild is needed; allow up to a minute (`AUTH_SETTINGS_TTL_SECONDS`).
2. **Your list (build time, optional).** `NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS=google,apple,facebook,github` is an allow-list **and** the display order. Leave it empty to offer every provider Supabase reports as enabled. Changing it needs a new build (it is a `NEXT_PUBLIC_*` value). If Supabase's settings cannot be read, the list is shown as written. Names the application cannot start (anything outside the Supabase SDK's provider list, e.g. `myspace`) are skipped and logged once, never rendered. Custom OIDC providers can be listed as `custom:<name>` (Supabase does not report them, so the list is the only input for those).
Providers without a dedicated icon (all but Google, Apple, Facebook, GitHub, Microsoft and X) get a lettered mark, so a new provider works by configuration alone.

**Worked example, Google.**

**In Google Cloud** (<https://console.cloud.google.com> → *Google Auth Platform*):
1. *Branding / consent screen*: app name, support e-mail; scopes `openid`, `email`, `profile`. While in *Testing* mode add the Google accounts allowed to sign in.
2. *Clients → Create client → Web application*. **Authorized JavaScript origins:** `https://<your-site>`. **Authorized redirect URIs:** exactly `https://<project-ref>.supabase.co/auth/v1/callback` (the "Callback URL (for OAuth)" shown on Supabase's Google page) and nothing else.
3. Copy the **Client ID** and **Client secret**.

**In Supabase** (dashboard of the same project):
1. **Authentication → Sign In / Providers → Google**: enable, paste the Client ID and Client secret, save. Keep *Skip nonce checks* off. The secret lives **only here**: never in Git, a chat, a Cloudflare variable or any `NEXT_PUBLIC_*`.
2. **Authentication → URL Configuration**: Site URL `https://<your-site>`; Redirect URLs `https://<your-site>/fr/auth/callback` and `https://<your-site>/ht/auth/callback`.

Other providers follow the same pattern (client id/secret created at the provider, entered under *Sign In / Providers → \<provider\>*, the provider's redirect URI set to the same `https://<project-ref>.supabase.co/auth/v1/callback`); each provider's own console has its own steps. To add or remove one: enable/disable it in Supabase (and edit your list if you use one).

**Why Google was not visible before:** the button used to be shown only when a *build* variable (`NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS=google`) had been set and the site rebuilt, and nothing said so. Enabling Google in Supabase therefore changed nothing, and Google sat in a separate card. The pages now read the project's real settings at run time.
**Order of events** (do not mix the two callbacks): browser → Supabase `/auth/v1/authorize` → **the provider** → **Supabase** `https://<project-ref>.supabase.co/auth/v1/callback` (the URI the provider must allow) → **your site** `https://<your-site>/<locale>/auth/callback` (the URL Supabase must allow).
*Verified locally (stub and local GoTrue, not a real provider):* the settings are read from a real local GoTrue, buttons hide when a provider is disabled, any provider id enabled in the settings is rendered in the same card and starts Supabase's authorize endpoint with PKCE and the locale callback, and the callback/PKCE code exchange works. *Not verified:* a real round trip with Google or any other provider: that needs your provider client and Supabase configuration. After configuring, test each provider on `/fr/auth/login`, then check **Authentication → Users** shows that provider.
Note that if a customer signs up with e-mail and later uses Google with the same address, whether Supabase merges the two identities is a Supabase project setting (*automatic linking*): check it before launch.

### 6.4 Step 4: make your account the first administrator

This is done **once**, by setting one value on the API. The API reads it at start-up, adds that account to its `staff_members` table as **Owner**, records an audit event, and from then on **ignores the setting for good**.

**Why this is safe:** no password or key is involved; the value is only an ID; it works only while the staff table is **empty**; once anyone is a team member the value does nothing (even if left in place or changed); there is no web page or public endpoint for it.

**A technical person does this (about five minutes):**

*Local development*
```bash
cd ana-depot-api
echo 'ANA_BOOTSTRAP_ADMIN_SUBJECT=<your account id>' >> .env
set -a; source .env; set +a
SPRING_PROFILES_ACTIVE=local mvn spring-boot:run      # restart the API
```
*Azure Container App (the documented API host)* — portal: **Container Apps → your app → Application → Containers → Environment variables → Add** (name `ANA_BOOTSTRAP_ADMIN_SUBJECT`, value your ID) → **Save as a new revision**. Or with the CLI:
```bash
az containerapp update -n <app> -g <resource-group> --set-env-vars ANA_BOOTSTRAP_ADMIN_SUBJECT=<your account id>
```
*Any other host:* add the environment variable and restart the API.

**Check that it worked.** The API log says `Initial store administrator provisioned from configuration (user id …)` (Azure: `az containerapp logs show -n <app> -g <resource-group> --follow`).
If it says `…is set but IGNORED: the store already has team members`, someone is already provisioned (see §6.7). If it says `…is not a user id`, the value is not an ID: copy the **User UID**, not the e-mail.

**Then clean up (recommended).** Remove the variable (`az containerapp update … --remove-env-vars ANA_BOOTSTRAP_ADMIN_SUBJECT`, or delete it in the portal). It is already inert; removing it just avoids confusion.

**Fallback if you cannot change the API's settings** (you can still open the application's database with any SQL client, e.g. `psql` or your database provider's console):
```sql
-- 1. which schema holds the table (usually "public" or "ana_depot")
select table_schema from information_schema.tables where table_name = 'staff_members';
-- 2. only if the table is empty, and with YOUR account id
insert into <schema>.staff_members (user_id, active, granted_at, note)
values ('<your account id>', true, now(), 'first administrator (manual)');
```
(The `role` column defaults to `OWNER`.) This works, but it is a direct database write: unlike the supported method it records **no audit event**. Prefer the variable.

### 6.5 Step 5: sign in and open the dashboard

1. Go to `https://<your-site>/fr/admin` (or `/ht/admin`). This address is permanent. You can also use the **Administration** link in the footer of every page, or, once signed in as a team member, **Account → Administration** (also in the mobile menu).
2. Not signed in? You are sent to the normal sign-in page and brought back to the administration. There is **one** sign-in for everybody; there is no separate admin login or admin registration.
3. **Second factor.** In production the API requires every team member to verify a second factor (`ANA_STAFF_REQUIRE_MFA`, default on with the `prod` profile). On first sign-in you scan a QR code with an authenticator app (Google Authenticator, Authy, 1Password…) and enter the 6-digit code. The Supabase project must have TOTP enabled (§5.3).
   **Immediately afterwards** create your **recovery codes** (administration → account menu → **Security**) and store them somewhere safe: they are your way back in if you lose your phone.
4. You land on the **dashboard** (`/fr/admin/dashboard`): reservations, payments received, outstanding amounts (HTG and USD apart), with the store-management menu on the left (on a phone: the ☰ button). **Account menu → Se déconnecter** signs you out. Refreshing the page or typing the address directly works.

Customers and signed-out visitors cannot see any of it: `/admin` shows nothing until the server confirms the account is staff.

### 6.6 Step 6: invite colleagues

Colleagues are **not** added by editing the database.
1. In the administration open **Équipe / Team** → create an invitation, choose a **role** (Owner, Manager or Staff) and a note. A one-time code is shown **once** (valid 7 days by default; the API stores only a hash). Copy it.
2. Send it to the colleague by a private channel.
3. The colleague creates their own account (§6.1) or signs in, then opens `https://<your-site>/fr/account/join-team` and enters the code (an invitation link carries it after `#code=`, which browsers never send to a server). They become a team member on their next request and set up their own second factor.
4. In **Équipe** you can switch a member off and on again, and see who has not made recovery codes yet. Nobody can change their own access; the last active Owner cannot be removed.

Roles (fixed): **Owner** (everything, including team and settings), **Manager** (day-to-day operation), **Staff** (counter work). The server decides what each may do (`docs/api.md`, "Roles and permissions").

### 6.7 If access is denied

| What you see | Meaning | What to do |
|---|---|---|
| **"Accès refusé"** with your e-mail | You are signed in but are not a team member | Check the e-mail shown is the account you provisioned. Copy the ID shown and compare it with the value you gave the API. If you never provisioned it: §6.4. If you hold an invitation code: use the link on the same page |
| API log: `…is set but IGNORED: the store already has team members` | The one-time setup already ran, possibly for a **different** account (a wrong but valid ID uses it up) | Any SQL client on the application's database: `select user_id, active, role, note, granted_at from <schema>.staff_members;`. If the wrong account is listed and nobody else uses the administration yet: `delete from <schema>.staff_members where user_id = '<wrong id>';`, then provision again (§6.4). Never do this once real colleagues exist |
| **"Vérification des autorisations impossible"** | The website cannot reach the API (or got an unexpected answer). Access is refused for safety | Check `NEXT_PUBLIC_API_BASE_URL` (a build variable), that the API is up (`/actuator/health`), and that it can verify tokens (`SUPABASE_URL` set to the **same** project) |
| You are sent back to sign-in with *session expired* | The login expired or was revoked | Sign in again |
| The second-factor screen appears | Normal for team members in production | Enrol or enter your code. Lost your phone: use a recovery code ("I lost my authenticator"); without one, an operator must remove your factor in the Supabase dashboard (Authentication → Users; the exact screen is not verified, see [`auth.md`](../ana-depot-api/docs/auth.md)) |
| "Account creation closed" when you try to sign up | Supabase *Allow new users to sign up* is off | Switch it on, or create the user in the dashboard (§6.1 B) |

There is no "contact an administrator" dead end: the first administrator is created by §6.4, which needs only Supabase dashboard access and the ability to change one setting on the API.

### 6.8 Quick reference

| I want to… | Do this |
|---|---|
| Create my account | §6.1 |
| Find my account ID | the "Accès refusé" page, or Supabase → Authentication → Users → User UID |
| Become the first administrator | set `ANA_BOOTSTRAP_ADMIN_SUBJECT` on the API once (§6.4) |
| Open the dashboard | `/fr/admin` · footer "Administration" · Account → Administration |
| Enable Google (or another provider) | the provider's OAuth client + Supabase → Providers → enable + redirect URLs (§6.3) |
| Enable account creation | Supabase → Authentication → Sign In / Providers → Allow new users to sign up |
| Add staff | Administration → Équipe → invitation code → colleague opens `/account/join-team` |
| Reference for developers | [docs/authentication.md](docs/authentication.md#store-owner-setup), [`ana-depot-api/docs/auth.md`](../ana-depot-api/docs/auth.md#store-owner-setup) |

---

## 7. Application usage

Only features that exist are listed.

### Customer
- **Browse and search:** `/fr/products` (filters: category, currency, price range for a chosen currency, wholesale; sort), `/fr/search?q=…` (PostgreSQL full-text search, accent-insensitive), product pages with variants and price tiers.
- **Pricing and currency:** each product shows one price per currency it is sold in (HTG, USD or both), always with the ISO code. Choose the quantity: the price that applies and the next wholesale tier are shown. The cart keeps one total per currency. The server re-prices every line when the reservation is sent.
- **Reserve:** `/fr/cart` → `/fr/reserve` (contact, pickup and payment choice, review; terms must be accepted). Accounts are optional. A confirmation page gives the **reference**.
- **Track:** `/fr/reservations` with the reference **and** phone (or your account's list at `/fr/account/reservations`). Statuses: pending → accepted → ready for pickup → collected, or rejected/cancelled/expired. You can cancel until the store prepares it.
- **Local pickup:** the store's address, hours, contact and instructions come from the pickup settings the store enters; nothing is invented. A "ready" reservation is held for a number of days, with a reminder, then expires.

### Administrator (`/fr/admin`)
- **Dashboard:** counts and money per currency, items that need attention.
- **Products, categories, inventory:** guided product form (category → basics → images → attributes → variants → prices per currency → wholesale tiers → stock → review; save draft or publish); stock add/reduce/recount with a reason and a movement history.
- **Reservations:** search and filter; open one to accept, reject (reason), mark ready, record a payment (per currency; refused above the balance), collect (needs fully paid; deducts stock once), cancel, expire, add notes, change pickup, read the history. Another person's concurrent change is detected, never overwritten.
- **Store settings:** pickup details and hold period; only decided settings are editable, the rest says "not configured".
- **Customer requests:** customers are read from reservations; guests can be corrected in place, registered customers are read-only. Customer-visible notes are written in the customer's language. Failed or pending notification e-mails can be reviewed and resent (*Notifications*).
- **Team and security:** invitations, roles, second factor and recovery codes (§6).

## 8. Testing

All commands from `ana-depot-web` unless stated. Everything marked **local** needs no external service beyond what is named.

| Kind | Command | Needs |
|---|---|---|
| **Unit** (pure logic, mocked Supabase/fetch, static guards) | `npm test` | nothing |
| **Type checking** | `npm run typecheck` | nothing |
| **Linting** | `npm run lint` | nothing |
| **Production build** | `npm run build` (plain Next build) · `npm run cf:build:dev` / `cf:build:prod` (Worker bundle + guards) | env vars of §4.6 |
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
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_stubstubstubstub1234 NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:54399 npm run build
node e2e/stub-supabase/stub.mjs &
AUTH_SETTINGS_TTL_SECONDS=0 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_stubstubstubstub1234 NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:54399 npx next start -p 3100 -H 127.0.0.1 &
WEB_URL=http://127.0.0.1:3100 npm run e2e:admin-entry
```
**What is not covered by any test:** hosted Supabase, a real Google round trip, real R2, real Cloudflare deployment, real Stripe, a physical phone for the PWA.

## 9. Deployment

*Documented, not verified: no hosted deployment has been exercised from this repository.* The full Cloudflare guide (settings, caching findings, first-deployment checklist) is
[docs/cloudflare-deployment.md](docs/cloudflare-deployment.md); the API pipeline is [`ana-depot-api/docs/deployment/github-actions-dev.md`](../ana-depot-api/docs/deployment/github-actions-dev.md).

### Web app (Cloudflare Workers via OpenNext)
- **Build/deploy commands** (Workers Builds, one project per Worker): development `npm run cf:build:dev` then `npm run cf:deploy:dev` (Worker `ana-depot-web-dev`, `wrangler.dev.jsonc`); production `npm run cf:build:prod` then `npm run cf:deploy:prod` (Worker `ana-depot-web`, `wrangler.jsonc`). The Worker name in the dashboard must equal `name` in the config. Root directory `/`, production branch `main`, Node 24 from `.node-version`.
- **Variables:** every `NEXT_PUBLIC_*` and `SECURITY_*` value of §4.6 goes under **Settings → Build → Variables and secrets** (they are inlined at build time; a change needs a new build). `API_BASE_URL` is the only runtime variable. **The web app needs no secret.**
  Production minimum: the three Supabase/API values, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_TERMS_VERSION`, `NEXT_PUBLIC_ASSET_ORIGINS`, `SECURITY_HTTPS_ONLY=true`. The API must be reachable during the build.
- **Cloudflare resources:** a private R2 cache bucket (`ana-depot-web-cache` / `-dev-cache`, created by the deploy step) and two Durable Object classes, declared in `wrangler*.jsonc`.
- **Domain and redirect URLs:** add the domain under the Worker's *Settings → Domains & Routes*, then make the same origin appear in `NEXT_PUBLIC_SITE_URL`, the API's `ANA_CORS_ALLOWED_ORIGINS`, and Supabase *Site URL* + *Redirect URLs* (§5.3), and redeploy.
- **Every push to `main` builds and deploys** when Workers Builds is connected.

### API (container)
`docker build -t ana-depot-api .` produces a non-root image; **no secret is baked in**. The documented target is the Azure Container App `ana-depot-api-dev`: pushes to `main` run the tests, build the image tagged with the commit SHA and update the app (OIDC, no stored credentials). Configuration lives in the Container App's environment and secrets (templates: [`docs/staging/`](../ana-depot-api/docs/staging)). Run with `SPRING_PROFILES_ACTIVE=prod`; **it refuses to start** when the database, token issuer or required settings are missing, and requires staff second factor unless you opt out. Probes: liveness `/actuator/health/liveness`, readiness `/actuator/health/readiness`.
**A production environment has not been defined or deployed in these documents**; the pipeline described is for the dev app.

### PWA, service worker and caches
The service worker (`/sw.js`) is generated per build and named `ana-<PWA_VERSION>-…`; by default each build gets a new version, and the old caches are deleted when the new worker activates. Updates are **silent**: the new worker waits, and the page reloads once onto it at a safe moment (page change, background tab, idle) and **never** over unsaved work, an upload, a write in flight, or on reserve/tracking/auth pages. Private pages (admin, account, auth) are never cached. Details: [docs/pwa.md](docs/pwa.md).
Cache layers to know when "I deployed but see the old site": the browser's service-worker cache (above), Cloudflare's static-asset cache (`/_next/static/*` is immutable and content-hashed, so it never goes stale), and Next's ISR/data cache for catalog pages (about 60 s; staff changes trigger a revalidation).

### Verify a deployment
1. Worker/Pages build is green; the API's *Verify the new revision* step passes (readiness `UP`).
2. `node scripts/cf-smoke.mjs https://<site>` (read-only HTTP matrix; fails on any 5xx).
3. `node ../ana-depot-api/dev/staging/probe.mjs --web https://<site> --api https://<api>` (TLS, HSTS, CSP, CORS, 401s, no secrets in public JS).
4. In a browser: `/fr` and `/ht` load, `/fr/auth/login` shows the sign-in form (and the OAuth providers you enabled), `/fr/admin` redirects a signed-out visitor to sign-in, a team member reaches the dashboard.
5. `https://<site>/sw.js` contains the version of the new build; reload twice and confirm the old tab updates.

### Roll back
- **Web:** Cloudflare → Workers & Pages → `ana-depot-web` → **Deployments** → roll back to a previous version (the cache bucket is shared by all versions, so re-check the first page load).
- **API:** deploy the previous image: `az containerapp update -n <app> -g <rg> --image <registry>/ana-depot-api:<old-sha>`. Database migrations are **not** rolled back: check the migrations between the two versions first.
- **Supabase settings** have no rollback: note the old value before changing a provider or redirect URL.

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| **The web app fails to start/build** with "Refusing to build: … key_is_secret" | a secret/service-role key was put in the public key variable | use the **publishable** key (§5.1) |
| Web build fails or pages show "unavailable" for sign-in | `NEXT_PUBLIC_SUPABASE_URL`/key missing or malformed; every auth screen then says the connection is unavailable and `/admin` is denied | fix `.env.local`, restart `npm run dev` (rebuild in production) |
| `npm run dev`: the page does not change after editing `.env.local` | env files are read at start | restart the dev server |
| **Supabase connection fails** (sign-in error "Impossible de joindre le service de connexion") | wrong project URL, project paused, network | open `<NEXT_PUBLIC_SUPABASE_URL>/auth/v1/settings` in a browser: it should return JSON |
| API does not start: *datasource* errors | wrong `SPRING_DATASOURCE_*`, database not running (`docker compose up -d postgres`), pooler on port 6543 | see [`docs/database-providers.md`](../ana-depot-api/docs/database-providers.md) |
| Every API call is 401 | the API does not know your Supabase project | set `SUPABASE_URL` / `SUPABASE_JWT_ISSUER` (exact `https://<ref>.supabase.co/auth/v1`) |
| **A social sign-in button (e.g. Google) does not appear** | the provider is not enabled in Supabase (the page follows Supabase), or it is missing from / misspelled in `NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS` (if you use that list; an unsupported name is logged by the web server as "cannot start … will ignore"), or the settings are cached (≤ 60 s), or Supabase was unreachable | Supabase → Authentication → Sign In / Providers → enable the provider; reload after a minute. Check `<supabase-url>/auth/v1/settings` shows `"<provider>":true`; if you set the list, include the provider and rebuild |
| **OAuth redirect error** (`redirect_uri_mismatch` from Google, or a Supabase "redirect URL not allowed" page, or `/auth/error?reason=oauth`) | the provider's *authorized redirect URI* (e.g. Google's) is not exactly `https://<ref>.supabase.co/auth/v1/callback`, or the site's `/<locale>/auth/callback` is not in Supabase *Redirect URLs*, or Site URL is wrong | fix those two lists (§6.3); they are different URLs for different hops |
| Verification e-mail never arrives / link says invalid | built-in sender limits or no SMTP; templates not the token-hash ones; link opened in another browser for a PKCE flow | configure SMTP and the templates (§5.3); locally read Mailpit |
| **A customer cannot open the administration** | correct: customers are denied | the account must be provisioned (§6.4) or hold an invitation code |
| **First administrator provisioning fails** | value is an e-mail, not a UUID; the API was not restarted; staff table already non-empty; the account was created in a different Supabase project than the API trusts | follow §6.4 *Check that it worked* and §6.7 |
| Admin shows "Vérification des autorisations impossible" | API unreachable from the **server** of the web app, or CORS/URL wrong | check `NEXT_PUBLIC_API_BASE_URL` / `API_BASE_URL`, API health, `ANA_CORS_ALLOWED_ORIGINS` |
| **Database migration fails** at API start | the application role does not own the tables, a pooler in transaction mode, or a manually edited schema (`ddl-auto=validate`) | use a direct (non-transaction-pooled) connection and the owning role (`docs/database-providers.md`); never edit tables by hand |
| **Application does not update after deployment** | the Worker build did not finish or used old build variables; `NEXT_PUBLIC_*` changed without a rebuild | check the Workers Builds log, trigger a new build, then hard-reload |
| **PWA shows an old version** | the new service worker is waiting until a safe moment | navigate to another page, or close all tabs of the site and reopen; DevTools → Application → Service Workers → *Unregister* / *Clear storage* for a stuck device. Reserve/tracking/auth pages are intentionally never auto-reloaded |
| Images do not load or uploads fail | `R2_*` incomplete (uploads disabled by design), CORS rule on the bucket missing, `NEXT_PUBLIC_ASSET_ORIGINS` not set to the public origin | `docs/storage-r2.md` |
| Reservation cannot be sent | `NEXT_PUBLIC_TERMS_VERSION` empty or different from the API's `ANA_TERMS_VERSION`; pickup not configured | set both equal (rebuild); configure pickup in the administration |

## 11. Documentation map

| Topic | Document |
|---|---|
| Authentication, sign-in screens, Supabase UI blocks, owner setup (developer view) | [docs/authentication.md](docs/authentication.md) |
| Authorization, staff provisioning, roles, MFA, recovery | [`ana-depot-api/docs/auth.md`](../ana-depot-api/docs/auth.md) |
| Cloudflare deployment | [docs/cloudflare-deployment.md](docs/cloudflare-deployment.md) |
| API deployment (Azure, GitHub Actions) and staging runbook | [`github-actions-dev.md`](../ana-depot-api/docs/deployment/github-actions-dev.md), [`docs/staging/`](../ana-depot-api/docs/staging/README.md) |
| PWA and updates | [docs/pwa.md](docs/pwa.md) |
| Architecture of the API | [`ana-depot-api/docs/architecture.md`](../ana-depot-api/docs/architecture.md), ADRs in `ana-depot-api/docs/adr/` |
| Database, migrations, providers | [`database.md`](../ana-depot-api/docs/database.md), [`database-providers.md`](../ana-depot-api/docs/database-providers.md), [`supabase-database.md`](../ana-depot-api/docs/supabase-database.md) (only if you host the database on Supabase) |
| API contract | [`ana-depot-api/docs/api.md`](../ana-depot-api/docs/api.md) |
| Storefront and admin integration | [docs/storefront-integration.md](docs/storefront-integration.md), [docs/admin-integration.md](docs/admin-integration.md) |
| Product model (catalog, pricing, stock, money) | [docs/product-model.md](docs/product-model.md) |
| Open business decisions | [`ana-depot-api/docs/decisions.md`](../ana-depot-api/docs/decisions.md) |
| Design system, SEO | [docs/design-system.md](docs/design-system.md), [docs/seo.md](docs/seo.md) |
| Local Supabase stack | [`ana-depot-api/docs/local-supabase.md`](../ana-depot-api/docs/local-supabase.md) |
| Security controls and hardening checklist | [`ana-depot-api/docs/security.md`](../ana-depot-api/docs/security.md) |

Contributor rules for AI-assisted work are in [CLAUDE.md](CLAUDE.md).
