# Authentication & authorization (ana-depot-web)

Ana Dépôt uses **Supabase Auth** as its identity provider. The old demonstration sign-in (any password created a local
session, `admin@…` meant "staff", `wrong-password` showed an error) has been **removed**. What is real and what is not:

| | Status |
|---|---|
| Customer sign-up, e-mail verification, sign-in, sign-out, password recovery/reset, session persistence/refresh | **Real** (Supabase Auth through `@supabase/supabase-js` + `@supabase/ssr`; UI = the Supabase UI "password-based auth" block, see below) |
| Protected customer account pages (`/account/**`) | **Real** (client-side Supabase session and backend application-context checks) |
| Staff sign-in and admin display gate (`/admin/**`) | **Real** (client-side Supabase session and backend `staff: true`; Spring Boot authorizes every API operation) |
| Backend JWT validation, `GET /api/v1/me`, staff provisioning | Implemented in `../ana-depot-api` — see `../ana-depot-api/docs/auth.md` |
| Admin **data** (products, stock, reservations, payments, customers, reports, pickup settings) | **Real**: `/api/v1/admin/**` (see `admin-integration.md`) |
| Linking account ↔ reservations | **Real**: reservations made while signed in are linked by the API to the account; `/account` reads `/me/profile` and `/me/reservations` (see `storefront-integration.md`) |

## The auth UI: Supabase UI "password-based-auth-nextjs" block
The only sign-in / sign-up / recovery UI is the **Supabase UI Library block** `password-based-auth-nextjs` (registry `https://supabase.com/ui/r/password-based-auth-nextjs.json`; docs `https://supabase.com/ui/docs/nextjs/password-based-auth`) plus the `social-auth-nextjs` block,
**copied as source** into `src/components/auth-block/` (this is how that library is meant to be used; it is not a hosted portal and not `@supabase/auth-ui-react`, which is
deprecated and must not be added). There are **no custom auth forms** any more and nothing sends people to a hosted login page or the Supabase dashboard.

| Route (under `/fr` and `/ht`) | Block component | Notes |
|---|---|---|
| `/auth/login` | `LoginForm` | `?next=` (checked by the official `safe-next-path` item), `?status=expired|signed_out`, resend when the address is not verified; the "Continue as guest" link is rendered by the page OUTSIDE the form |
| `/auth/sign-up`, `/auth/sign-up-success` | `SignUpForm`, sign-up-success page | the success screen is identical for new and already-registered addresses; resend uses the address kept in `sessionStorage` (never in a URL) |
| `/auth/forgot-password` | `ForgotPasswordForm` | neutral confirmation for known and unknown addresses |
| `/auth/update-password` | `UpdatePasswordForm` | needs the recovery session created by the e-mailed link; without one Supabase answers "session missing", shown as "link invalid or expired" |
| `/auth/error` | (block "error" page) | failed e-mail link; shows no inputs and never says why |
| `/auth/callback` | the block's `confirm` route + the social block's `oauth` route, merged under `/{locale}/auth/callback` | exchanges `code` (PKCE, OAuth) **or** `token_hash`+`type` (e-mail links) for the cookie session; relative redirects; failures and OAuth cancellation go to `/auth/error` |
| `LogoutButton` | block `LogoutButton` | bound to the shared session store; used by the account menu |
| (inside the login and sign-up cards, only when there are providers) | `social-auth-nextjs` `LoginForm`, as `OAuthProviderButtons` | a divider and one button per OAuth provider (see "Which methods are offered"); NOT a card of its own |

How the block was adapted (and why it was not installed with the registry CLI as-is): the registry block targets Next.js (a `middleware.ts` that redirects every public page to the login, which is unusable for a storefront, server clients and `app/auth/*` route files), and this app is a static React SPA with a single `@supabase/ssr` browser client (`lib/auth/supabase-browser.ts`).
So the block's forms, pages, logout button and confirm route were copied as source and adapted (the confirm route became the browser module `lib/auth/callback.ts`); there is **one** Supabase client and one cookie session.

**The block's UI primitives are the registry's own shadcn components.** `button`, `card`, `input` and `label` are the registry dependencies of `password-based-auth-nextjs`; they are copied verbatim from
`https://ui.shadcn.com/r/styles/new-york-v4/<name>.json` into `src/components/auth-block/ui/` (each file names its source). They bring `radix-ui`, `class-variance-authority`, `clsx` and `tailwind-merge`, and `src/lib/utils.ts` (shadcn's `cn`).
Branding is done in two places only: (1) `src/app/globals.css` aliases shadcn's semantic colour names to Ana's tokens (`primary` = deep teal `brand-700`, `background` = warm canvas, `accent` = terracotta tint used for hover, `destructive` = danger, `ring` = `brand-600`), so there is no second theme;
(2) a few documented edits in the copied files (44px control heights, `rounded-control`/`rounded-card`/`shadow-card` tokens, `CardTitle` is the page `<h1>` in the display font). `src/components/auth-block/auth-block.test.ts` guards that these files exist with their provenance and that no hand-written look-alike returns.
Do not re-run `npx shadcn add` for these four (it rewrites `globals.css`); update them by re-copying from the registry and re-applying the listed edits.

### Component map: official source -> this app (every deviation is listed in the file's header comment)
| App file | Official source (registry item, file) | Deviations from the registry source |
|---|---|---|
| `auth-block/login-form.tsx` | `password-based-auth-nextjs`, `components/login-form.tsx` | i18n strings; error = Supabase error CODE mapped to a fr/ht message; shared browser client; locale-aware `Link`/router; `/account` instead of `/protected`. **Gaps filled:** `?status=` banners (signed out / session expired), "resend" for an unverified address (`supabase.auth.resend`) |
| `auth-block/sign-up-form.tsx` | same, `components/sign-up-form.tsx` | i18n; `emailRedirectTo` through the locale callback; `options.data.locale` (e-mail language); **project privacy rule:** `user_already_exists` ends on the same success screen as a new address; the address is kept in `sessionStorage` for resend |
| `auth-block/forgot-password-form.tsx` | same, `components/forgot-password-form.tsx` | i18n; `redirectTo` through the locale callback |
| `auth-block/update-password-form.tsx` | same, `components/update-password-form.tsx` | i18n; `/account`; "session missing" shown as "link invalid or expired" |
| `auth-block/sign-up-success.tsx` | same, `app/auth/sign-up-success/page.tsx` | translated; **gap filled:** resend (`supabase.auth.resend({ type: "signup" })`) |
| `app/pages/auth/error.tsx` | same, `app/auth/error/page.tsx` | never prints the raw error (no "why"); two next-step links |
| `auth-block/logout-button.tsx` | same, `components/logout-button.tsx` | goes through the app's session store (`supabase.auth.signOut` on the shared client + client state), then the localized login page |
| `auth-block/oauth-provider-buttons.tsx` (+ `provider-icon.tsx`, `lib/auth/oauth-providers.ts`) | `social-auth-nextjs`, `components/login-form.tsx` | the same `signInWithOAuth({ provider, options: { redirectTo } })` call, but the provider is a variable (one list-driven component for every provider, labels/marks from ONE metadata table), it renders inside the sign-in/sign-up card after a divider instead of as a card of its own, nothing renders for an empty list, i18n, redirect through the locale callback with the official `safeNextPath` |
| `auth-block/sign-up-closed.tsx` | (none: a notice, no inputs) | shown instead of the sign-up form when the project has `disable_signup` on |
| `lib/auth/callback.ts` + `app/pages/auth/callback.tsx` | `password-based-auth-nextjs` `app/auth/confirm/route.ts` + `social-auth-nextjs` `app/auth/oauth/route.ts` | one page under `/{locale}/auth/callback`, run in the browser; `code` (PKCE) or `token_hash`, exchanged once per load; continues to a locale-less, same-origin `next` |
| `lib/safe-next-path.ts` | `safe-next-path` | **verbatim** |
| `auth-block/password-input.tsx` | (none: a gap of the block) | the block's `Input` plus a show/hide button (`aria-pressed`, `aria-controls`, fr/ht labels `auth.showPassword`/`hidePassword`); presentation only — id, name, value and `autocomplete` are the caller's, it validates and stores nothing, and the field starts hidden on every mount. Used by the sign-in, sign-up and update-password forms |
| `auth-block/shell.tsx` | the block's page wrapper (`flex min-h-svh items-center justify-center`) | Ana branding AROUND the card, never inside it: a deep-teal panel beside the card on large screens (below it on phones, so the form comes first) listing only real account features. Static text, no inputs, no auth logic |
| `auth-block/ui/{button,card,input,label}.tsx` | shadcn registry dependencies of the block | branding edits only (see below) |
| `lib/auth/supabase-browser.ts` | `supabase-client-nextjs` (`client.ts`) | the app's one `@supabase/ssr` `createBrowserClient` (cookie storage, PKCE, `detectSessionInUrl: false` because the callback page exchanges the code itself); there is no server client or middleware |

**There is no authentication abstraction layer.** The forms call `supabase.auth.signInWithPassword`, `signUp`, `resend`, `resetPasswordForEmail`, `updateUser` and `signInWithOAuth` directly, as the registry source does. The only application code around them
is `lib/auth/errors.ts` (maps a Supabase error `code` to a dictionary key: the localization of error text, nothing else), the session store (`lib/auth/auth-store.ts`, `use-session.ts`: client-side mirror of the Supabase session) and client-side route gates. There is no custom validation: the block's own
"passwords do not match" check, native browser validation (`required`, `type=email`) and Supabase's `weak_password` answer replace it (the earlier `lib/api/auth.ts`, hand-written `safe-next.ts`, field error component, `PasswordField` and password-strength helper were deleted).

### Gaps in the official library, and localization
- The Supabase UI library has **no localization mechanism and no theme properties**: the copied components contain English literals and Tailwind classes. Language is applied by replacing the literals with calls to the app's own dictionaries (`auth.*`, one system, fr + ht); branding by the token aliases in `globals.css` and the edits listed above. Nothing was rebuilt.
- **Limitations that remain:** the browser's native validation bubbles ("fill in this field", "include an @") are shown in the browser's language, not the page language; Haitian Creole copy still needs native review; Supabase's own English error text is never displayed (errors are mapped by code, unknown ones show a generic message).
- **E-mail language** is configurable and done through Supabase's documented templates: the sign-up form sends `options.data.locale`, and the templates in `../ana-depot-api/dev/supabase/templates/` branch on `{{ .Data.locale }}` (fr / ht). The password-reset e-mail is sent by `resetPasswordForEmail`, which cannot carry user data, so recovery e-mails use the user's stored sign-up locale.
- Gaps with no official screen, filled with the documented Supabase call and the smallest UI: resend confirmation (login and success page), signed-out / session-expired notices.
- Gap filled with presentation only (no Supabase call): a show/hide control on password fields (`password-input.tsx`).
- **Branding edits of the registry primitives** (each file's header lists them): card = `rounded-panel` + `shadow-raised` with roomier padding and an `text-h1` title; input = 48px, 16px text at every width (no iOS zoom), hover border; button = 48px default, semibold, `outline` hovering to the brand border on the warm muted surface. Errors and notices inside the forms are tinted boxes (`role="alert"` / `role="status"` unchanged).

### Which methods are offered (run-time discovery + the owner's list)
`lib/auth/auth-methods.ts` reads `GET <project url>/auth/v1/settings` (GoTrue's public settings document: `external` maps every provider, and the e-mail/phone switches, to a boolean, plus `disable_signup`; the publishable key is enough; verified against a real local GoTrue v2.184) from the browser, keeps the answer for 60 s per tab (a failure for 15 s; a page reload reads again) and decides with `resolveAuthMethods`:

| Input | Effect on the screens |
|---|---|
| any provider enabled in `external` (and valid for the installed Supabase SDK: `lib/auth/oauth-providers.ts` is the one table; keys such as `email`, `phone`, `anonymous_users` and providers the SDK cannot start are ignored) | one button per provider, inside the sign-in AND the sign-up card, after the e-mail form and a localized divider; nothing at all when there are none |
| `VITE_AUTH_OAUTH_PROVIDERS` (build time, optional; normalized: trimmed, lowercased, de-duplicated, `microsoft` = `azure`, `-` = `_`; `custom:<name>` accepted) | allow-list AND display order. Readable settings: only listed providers that are also enabled in Supabase (never a dead-end button). Unreadable settings: the list as written. Unsupported names: skipped, logged once on the server. Empty list: every enabled provider in the default order |
| `external.email` off | the e-mail forms disappear; OAuth buttons remain (sign-in card with buttons only) |
| `disable_signup` on | `/auth/sign-up` shows `SignUpClosed` (a notice, no form, no buttons) instead of a form Supabase would refuse |
| settings unreadable (network, non-200, unexpected body) | e-mail forms offered, OAuth = the owner's list as written (none if empty); one diagnostic log line, never a user-visible guess |

**Limits, stated plainly.** (1) The discovery document says a provider is *enabled*, not that its client id/secret are *correct*: a provider enabled with wrong credentials still fails at the provider, and the app then ends on `/auth/error?reason=oauth` (provider-neutral wording). (2) The owner's list is read at build time while discovery is read at run time: adding a provider to the dashboard shows it immediately only when no list is set (or after the list is edited and the site rebuilt). (3) `custom:<name>` providers cannot be discovered; the list is their only input. (4) Client ids and secrets live only in the Supabase dashboard; nothing here ever holds one.

`login` and `sign-up` render per request (`connection()`); the service worker never caches `/auth`. Errors that still come from Supabase are mapped by code (`provider_disabled`, `signup_disabled` have their own fr/ht message). Tests: `oauth-providers.test.ts` (parsing, aliases, unsupported ids, discovery, allow-list x Supabase, the exact `signInWithOAuth` argument per provider), `auth-methods.test.ts` (parser, decision rule, cache), `oauth-ui.test.ts` (rendered markup: none / one / several providers, one card, divider only when needed, sign-in and sign-up, e-mail provider off, fr and ht), the stub suites `e2e:admin-entry` (providers on/off/changed with no rebuild, three-to-five providers in one card, every provider's button -> authorize URL with PKCE and the locale callback, unsupported ones never rendered, e-mail registration) and `e2e:oauth-list` (the owner's build-time list), and, against a real local GoTrue, `e2e:oauth` / `e2e:auth-flows`.

### OAuth status: Google as the worked example (official `social-auth-nextjs` block)
**State of the code: complete and verified up to the provider, for every provider alike** (Google is only the example below; Apple, Facebook, GitHub, Azure… differ only in the console where the client is created). `OAuthProviderButtons` renders inside the sign-in and sign-up cards for each provider that Supabase reports enabled (previous section; it used to be a separate Google-only card that depended on a build variable, which is why enabling Google in the dashboard appeared to do nothing). It calls `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } })` through the app's `@supabase/ssr` browser client, which uses the PKCE flow (`flowType: "pkce"`); the verifier is kept in an `sb-<ref>-auth-token-code-verifier` cookie (`SameSite=Lax`, `Path=/`, `Secure` over HTTPS). `redirectTo` is `<origin>/<locale>/auth/callback?next=<path>`, with `next` checked by the official `safe-next-path`. The callback route (`app/[locale]/auth/callback/route.ts`) calls `exchangeCodeForSession(code)`, writes the session cookies and redirects (relative `Location`) to `next` or `/account`. A cancelled or failed round trip (`?error=…`) or a rejected code ends on `/auth/error?reason=oauth` (fr/ht wording about Google, not about e-mail links). The Spring API needs no change: it validates the Supabase JWT and attaches the customer profile by `sub`, whatever the provider.

**Order of events (do not mix the two callbacks):** browser -> Supabase `/auth/v1/authorize` -> **Google** -> **Supabase** `https://<project-ref>.supabase.co/auth/v1/callback` (this is the URI Google must allow) -> **Ana Dépôt** `https://<origin>/<locale>/auth/callback?code=…` (this is the URL Supabase must allow).

**What has to be done by hand to turn it on for a Supabase project (nothing of this has been done: no hosted project, Google client or Cloudflare access was available to the person who wrote this):**
1. *Google Cloud console > Google Auth Platform* (consent screen first: app name, support e-mail, scopes `openid`, `email`, `profile`; in "Testing" mode add the test accounts) > Clients > **Create client** > type **Web application**. Authorized JavaScript origins: `https://dev.anadepot.com` (later the production origin; `http://127.0.0.1:3100` only for local work). Authorized redirect URIs: **exactly** the "Callback URL (for OAuth)" shown in Supabase under the Google provider, `https://<project-ref>.supabase.co/auth/v1/callback`, and nothing else. Copy the Client ID and Client secret.
2. *Supabase dashboard (the development project) > Authentication > Sign In / Providers > Google*: enable, paste Client ID and Client secret (the secret lives only here, never in Git, a chat, a Cloudflare variable or any `VITE_*`), save. Leave "Skip nonce checks" off.
3. *Supabase dashboard > Authentication > URL Configuration*: **Site URL** `https://dev.anadepot.com`; **Redirect URLs**: `https://dev.anadepot.com/fr/auth/callback` and `https://dev.anadepot.com/ht/auth/callback` (the query string `?next=` is not part of the match; no wildcard is needed). Add `http://127.0.0.1:3100/fr/auth/callback` and `/ht/auth/callback` only if you test locally against that project.
4. **Nothing to do on Cloudflare.** The sign-in pages read the project's settings at run time: within a minute of step 2 (at once after a page reload) the Google card appears, with no build variable and no rebuild. (`VITE_AUTH_OAUTH_PROVIDERS=google` remains only as a fallback used while the settings cannot be read.)
5. Local work: Supabase CLI projects need `[auth.external.google]` (`enabled = true`, `client_id`, `secret = "env(...)"`) in `config.toml`, then restart the Auth container.

**Real test to run after step 2 (the part that could not be run here):** open `https://dev.anadepot.com/fr/auth/login` and `/ht/auth/login` (Google card visible) -> "Continuer avec Google" / "Kontinye ak Google" -> Google consent -> back on the site, signed in at `?next=` or `/account` -> in Supabase > Authentication > Users the user shows provider `google` -> `GET /api/v1/me` with that session returns the same `userId` as the Supabase user id and the customer profile after the first save -> cancel at the consent screen: `/auth/error?reason=oauth` -> sign in again with an existing e-mail/password account that has the same verified address: Supabase links the identities to one user (check Authentication > Providers > "Allow manual linking"/automatic linking behavior for the project before launch). **Account linking is a product/security setting of the Supabase project, not of this code.**

**Verified locally with the real Supabase stack (`npm run e2e:oauth`, 27 checks; not Google):** button in fr and ht next to the unchanged e-mail form; click stores the PKCE verifier cookie and navigates to `/auth/v1/authorize?provider=google` with an S256 challenge and the exact locale callback; open-redirect `next` replaced; a REAL PKCE `?code=` issued by GoTrue (via magic link, the same callback shape) is exchanged, session cookies written, `next` honoured, `//evil.example` refused, reuse of the code refused; cancelled, failed, invalid and verifier-less callbacks end on the Google error page in fr and ht without a session. Observation: after an exchange the main verifier cookie is removed, but supabase-js leaves its own per-flow bookkeeping cookies (`…-auth-token-flow-<hash>-code-verifier`, `…-flows-code-verifier`); they are library internals.

## Concepts (keep them apart)
1. **Supabase user identity** — who signed in (`auth.users`). Created by sign-up; e-mail verified by Supabase. This is the only thing Supabase decides.
2. **Ana Dépôt customer profile** — optional business record linked to that identity (`customerProfileId` in `/me`), owned by the backend.
3. **Account settings** — `user_accounts` in the API database: `ACTIVE` or `SUSPENDED`, plus the preferred currency (`HTG` or `USD`) and locale. A missing row is an active account with no preference. Not Supabase user metadata.
4. **Staff membership** — a backend record (`staff_members`) created by a trusted administrative process, **never** by registration and never from `user_metadata`.
5. **Store permissions** — the member's role (`OWNER`, `MANAGER`, `STAFF`) in that same table. The API turns it into permissions on every request (`../ana-depot-api/docs/auth.md`). The frontend only uses them to decide what to show.

Registering an account never makes anyone staff. An authenticated customer opening `/admin` gets "access denied".

## Application context (after sign-in)
Supabase proves identity. The API is the source of the profile, the preferences, the account status and what the interface may offer. After the session exists, the browser calls the configured backend origin directly at `GET /api/v1/me` with `Authorization: Bearer <access token>` (`src/lib/auth/app-context.ts`, one shared in-flight load per user, reused until the user changes, the answer is unusable, or it is older than five minutes). The answer is kept in that store. Protected account screens render nothing of their data until it has loaded: a suspended account sees the suspension notice and a sign-out (no `/me/profile` call), an expired token sees a sign-in link, an API failure sees a retry. A failed context request never shows the account as open.

`capabilities` decides which actions to offer (`RESERVE`, `OWN_RESERVATIONS`, `EDIT_PROFILE`, `EDIT_PREFERENCES`, `ADMINISTRATION`, `COMPLETE_STAFF_MFA`). Hiding a link is not authorization: `/admin` and every `/api/v1/**` write are checked again on the server. The header shows `profile.displayName` and `profile.avatarUrl` from that answer (the avatar only when the API returned an `https` URL). Preferred currency is `PUT /api/v1/me/preferences` and only reorders which of the product's own prices is shown first; prices are never converted. A guest makes no `/me` request and keeps the existing default currency.

Verified against a local GoTrue, Mailpit and the real API: `npm run e2e:app-context` (see the file header for the required local URLs). Not verified against a hosted Supabase project.

## Configuration
Copy `.env.example` to `.env.local`:

| Variable | Where | Meaning |
|---|---|---|
| `VITE_SUPABASE_URL` | build time, public | Project URL (`https://<ref>.supabase.co`, or `http://127.0.0.1:54321` for the local CLI) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` **or** `VITE_SUPABASE_ANON_KEY` | build time, public | The project's **public** key. Use whichever name your project uses; the publishable one wins if both are set |
| `VITE_API_BASE_URL` | build time, public | The one Spring Boot API origin used by all browser business requests. It is inlined into the browser bundle and must not contain credentials or a path. |
| `VITE_AUTH_OAUTH_PROVIDERS` | build time (optional) | Allow-list and order of the OAuth providers shown (comma-separated, e.g. `google,apple,facebook`); empty = every provider Supabase reports as enabled. See "Which methods are offered" |

**`VITE_*` variables are inlined at BUILD time**: changing them requires a rebuild (`npm run build`), not just a restart.

Which calls are made from where: **browser -> Supabase Auth** (sign-in/up, recovery, refresh) and **browser -> Spring Boot API** through `browserApiClient()`
(bearer token read from the current Supabase session on every call; never logged), including `GET /api/v1/me` for the application context. There is no web server: the site is static files, and the Supabase callback page exchanges the OAuth/verification code for the session in the browser.
`VITE_*` values are inlined at **build** time: change them and rebuild.

The **service-role key is not used by this app** and must never be added to the web project or exposed to the browser. Never commit real values
(`.env*` is git-ignored; only `.env.example` with placeholders is tracked). If the two Supabase variables are missing, every auth screen
says "not configured" and `/admin` is denied — nothing pretends to work.

### Supabase project settings (dashboard → Authentication)
- **Email provider** enabled with **Confirm email** ON (the UI assumes verification is required; if it is off, sign-up signs the user in directly and the UI handles that).
- **E-mail templates** (Authentication -> Emails): use the **token_hash links**, not the default links. Confirm signup:
  `<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=signup">...</a>`; Reset password: same with `type=recovery`. `{{ .RedirectTo }}` is the
  `/{locale}/auth/callback?next=...` URL this app sends. Reference templates (fr/ht, selected by `{{ .Data.locale }}`) are in `../ana-depot-api/dev/supabase/templates/`.
  **Why:** the default confirmation link of a *resent* verification e-mail uses the implicit flow (tokens in the URL fragment, which the callback does not accept: `detectSessionInUrl` is off) so the person
  sees "invalid link" although the address was verified; token_hash links work for sign-up, resend and recovery, and in any browser/device (no PKCE verifier cookie needed).
- **Site URL** = the deployed origin; **Redirect URLs** must include `https://<origin>/fr/auth/callback`, `https://<origin>/ht/auth/callback` (and `http://localhost:3000/...` for dev).
- Auth e-mails use PKCE links that return to `/{locale}/auth/callback?code=…&next=…`. Open the link in the **same browser** that requested it
  (the PKCE verifier is stored in a cookie); otherwise the screen says the link is invalid/expired and offers a resend.
- Consider password strength policy and CAPTCHA in the dashboard; the app maps `weak_password`, `over_*_rate_limit`, `invalid_credentials`,
  `email_not_confirmed`, `user_already_exists` to translated messages.

### Checklist for a HOSTED project (nothing of this was performed: no hosted project exists yet; the local project already satisfies it)
Authentication > Sign In / Providers: Email enabled, **Confirm email ON**, minimum password length set (the local project uses 8); other providers off unless configured.
Authentication > URL Configuration: **Site URL** = the deployed origin; **Redirect URLs** = `https://<origin>/fr/auth/callback`, `https://<origin>/ht/auth/callback` (plus the `workers.dev` origin of a development Worker). Authentication > Emails: the confirmation and recovery templates of `../ana-depot-api/dev/supabase/templates/` (token-hash links, fr/ht).
Separate hosted projects for development and production, each with its own URL, publishable key and redirect list; the web build variables (`VITE_SUPABASE_*`) select the project. SMTP: the built-in sender is not for production. Never put the service-role key in the web app.

### Local development with the Supabase CLI
A ready local stack (real GoTrue, ES256 signing keys, Mailpit, templates above) lives in `../ana-depot-api/dev/supabase`; start/stop/reset and findings are in
`../ana-depot-api/docs/local-supabase.md`. Put its Supabase URL and publishable key in `.env.local`; the checked-in `.env.example` supplies the local API default (`http://127.0.0.1:8080`) without a browser-side API URL.

## How sessions work
- `@supabase/ssr` stores the session in **cookies** (chunked), not in `localStorage`; no password is ever stored by this app.
- The browser client refreshes the session itself (`autoRefreshToken`) and writes the rotated tokens back to the same cookies. There is no server and no
  middleware; nothing reads the cookie outside the Supabase client, and the tokens are never copied to `localStorage`/`sessionStorage` (`check:architecture` fails CI).
- Cookies are first-party to the site origin; the API never receives them: it gets the access token as a bearer header from `http.ts`.
- The browser mirror (`src/lib/auth/auth-store.ts`, `useSession()`) starts as `loading` and becomes `signed_in` only after `getUser()` succeeds; it follows
  `onAuthStateChange` (sign-out in another tab, revoked/expired session ⇒ `signed_out`; the admin shell then returns to `/auth/login?status=expired&next=/admin`).

## Admin protection (deny by default; the API is the authority)
`app/layouts/admin-layout.tsx` → `AdminGate` (`features/admin/admin-gate.tsx`) runs **before any admin UI renders**: nothing of the administration is shown until the browser has confirmed the Supabase identity and the backend's `/me` answer. The static host serves the same public shell to everyone; it contains no administrative data, and every admin request is authorized by the API:

| Situation | Result |
|---|---|
| Auth not configured | "Connection not configured" page (no sign-in button: there is nothing to sign in to) |
| No session | redirect to `/auth/login?next=/admin` |
| Invalid/expired session, or backend answers 401, or `/me` describes another user | redirect to `/auth/login?status=expired&next=/admin` |
| Signed in, `staff: false` | "Access denied" page (no admin markup or data) |
| Backend unreachable / malformed answer | "Cannot verify your permissions": **denied** |
| Signed in, `staff: true` | admin shell renders |

**Entry point.** `/admin` (also reached from the bare, language-less URL, which the app redirects to a language) is the one place to start: it sits behind this gate and, for a verified team member, redirects to `/{locale}/admin/dashboard`.
After signing in through `/auth/login?next=/admin` the same gate runs again, so an administrator lands on the dashboard and a customer gets "Access denied". There is no separate admin sign-in, no admin sign-up and no second account:
an administrator is an ordinary Supabase account that also has a `staff_members` row in the backend. Administrators are Supabase users with a trusted `app_metadata.roles` (synchronized by the backend on sign-in; further staff by invitation codes): see `../ana-depot-api/docs/auth.md`.
Browser check: `npm run e2e:admin-entry` (stub stack; what the backend refuses per endpoint and role is proven by the API's `AdminAccessMatrixIntegrationTest`).

Caveat: the gate is display state. The real protection for data is the backend, which
authorizes every `/api/v1/admin/**` request from the bearer token; the gate decides what the first render shows. Hiding links is never the mechanism.

## Store Owner Setup
The step-by-step guide for the business owner (create the account, find it in Supabase (User UID), enable social sign-in and account creation, give the account the administrator role in Supabase, open `/admin`, invite staff, what to do when access is denied, local and production) is **[README section 6](../README.md#6-store-owner-setup)**. This is the developer summary of what exists and where it lives.

| Need | Mechanism | Where |
|---|---|---|
| An account that can become the administrator | an ordinary Supabase account: `/auth/sign-up` (if account creation is open), an OAuth provider, or *Authentication > Users > Add user* in the dashboard | the auth block / Supabase |
| Administrator | the account's trusted `app_metadata.roles` in Supabase (`admin` = Owner), synchronized by the API on sign-in. **No web screen, no public endpoint and no API variable**, by design: any such page would be a way to ask for staff rights | `../ana-depot-api/docs/auth.md#store-owner-setup` |
| Further staff | one-time invitation codes: *Administration > Équipe*, redeemed at `/account/join-team` | `features/admin/team.tsx`, `features/account/join-team.tsx` |
| Finding the administration | `/admin` (permanent entry point, locale-aware: `/fr/admin`, `/ht/admin`, bare `/admin` redirected by the app); footer link on every storefront page; **Account > Administration** and the mobile menu for team members only (`lib/auth/use-admin-entry.ts`: one `GET /me` per signed-in user per page load, none for guests; `canSeeAdminEntry` = staff or second factor pending) | `components/layout/footer.tsx`, `features/account/account-views.tsx`, `components/layout/mobile-nav.tsx` |

Showing or hiding a link is never the protection: `/admin` is gated for everyone and the backend authorizes every call. The "Accès refusé" page contains a pointer to the setup guide and the join-the-team link, and no administrative data.
Not verified: any of this against a hosted Supabase project.

## Team and second factor (after the first administrator)
- **Further team members join with a one-time code**, not by editing the database: *Administration > Équipe* creates a code (shown once; the API stores only its hash), the colleague signs in with their own account and opens `/{locale}/account/join-team` (the link carries the code in the URL *fragment*, which browsers never send to a server; the page removes it from the address bar when it is used). A wrong, used, revoked or expired code gives one and the same message. Members can be removed and restored; nobody changes their own access; the last active member cannot be removed. All members have the same rights (roles: decision D14).
- **Second factor.** When the API runs with `ANA_STAFF_REQUIRE_MFA=true`, `/me` answers `staff:false, mfaRequired:true` for a team member whose session has not passed a TOTP code, and the gate (`resolveAdminAccess` state `mfa_required`) renders ONLY `features/admin/staff-mfa.tsx`: enrol (QR + key) or verify, using Supabase Auth MFA with the public key. After success the page reloads and the server asks the API again; the API trusts only the signed `aal2` claim. Verified locally by `npm run e2e:team`; the hosted Supabase project must have TOTP enabled.

## Customer UX covered (French + Haitian Creole)
Sign-in, registration, verification pending/success/failure with resend, password recovery and reset (incl. expired link), expired session, invalid credentials,
weak password, rate limiting, network errors, "not configured", sign-out confirmation, unauthorized admin access.
Guests are never asked to register: browsing, cart, guest reservation and tracking (reference + phone) are untouched.

## Security decisions
- No custom password/session code; Supabase owns credentials and refresh-token rotation.
- Signed-in state is shown only after Supabase confirms; failures are returned as codes and translated, never as simulated success.
- Open-redirect protection on `?next=` (the official `safe-next-path` item) and in the callback page: it only continues to a same-origin, locale-less path (`safeNextPath`), so a link cannot send a fresh session to another host.
- `user_metadata` (first name) is used for **display only**; it is user-editable and never used for authorization.
- **Account enumeration (privacy).** Our screens never say whether an address has an account: sign-up shows the same "if this address can be used, a message was sent" screen for new and
  existing addresses (`user_already_exists`/`email_exists`/no-identities are all treated as success); sign-in answers wrong password and unknown address with the same message;
  recovery and resend always show the same neutral confirmation. **What remains observable, measured on GoTrue v2.184 (confirmations on):** the provider API itself, called directly with the
  public key, answers `POST /auth/v1/signup` for a **confirmed** account with `422 user_already_exists` (not obfuscated), and sign-in/recovery responses differ in timing (known account
  ~330 ms/~100 ms vs unknown ~40 ms/~30 ms). Hiding it in the UI does not close that; closing it needs sign-up to go through a server we control (disable public sign-up in Supabase and
  create users from the backend after rate limiting/CAPTCHA) - a product decision, not implemented.
- Sign-out uses `scope: "local"` (this browser). A "sign out everywhere" action is a possible later addition.
- Staff access is deny-by-default and fails closed when the backend cannot be reached.

## Tests (labelled by what they prove)
- **Mocked / unit** (`npm test`): `src/lib/auth/auth.test.ts` (mocked Supabase client: config validation, error mapping, the official safe-next-path, store transitions) and
  `src/components/auth-block/auth-block.test.ts` (static guards: old forms/routes gone, no auth inputs outside the block, one Supabase client, every auth page behind the unavailable gate,
  guest link outside the form, fr/ht auth key parity and no untranslated string).
- **Stub-based browser** (`npm run e2e:stub`, `e2e/stub-supabase/`): the built app against a tiny FAKE Supabase REST API. Used for states the real stack cannot produce on demand (HTTP 429, network failure) and fr/ht message checks. Not real Supabase.
- **Unavailable-state browser** (`npm run e2e:unavailable`, `e2e/unavailable/`): run against a build with missing or malformed config; asserts no inputs/forms on any auth route or `/admin`, and no Auth request.
- **REAL local-stack OAuth/PKCE flows, no API needed** (`npm run e2e:oauth`, `e2e/real-supabase/oauth-flows.mjs`; follows what the local project reports: with Google disabled it asserts the button is NOT shown): see "OAuth status" above. Google itself is not exercised.
- **Sign-in navigation with the service worker in control** (`npm run e2e:oauth-callback`, `e2e/real-supabase/oauth-callback-routing.mjs`; full local stack, real API and staff member): login fr/ht with and without `next`, direct and refresh, the callback with a real PKCE code and `next=/admin` ending on the administration, refresh after the callback, existing and expired sessions, unsafe `next` through the real callback, unknown pages still real 404s. Written for the dev.anadepot.com incident (a host that ignores `_redirects`): see `docs/migration/report.md` §0.7. `cf-smoke` also checks that the host consumed `_redirects`/`_headers`.
- **REAL local-stack auth flows, no API needed** (`npm run e2e:auth-flows`; the expectation is read from the local project's settings, `e2e/real-supabase/auth-flows.mjs`; needs the local Supabase stack, Mailpit and `node e2e/real-supabase/stub-api.mjs`): sign-up checks, verification e-mail in fr and ht, resend, unverified sign-in, verification link, session cookie, sign-out, protected page, `?next=`, used links rejected, recovery and reset, session refresh and unrefreshable session, duplicate registration, public pages, OAuth failure redirect. The `/api/v1/me*` calls hit a stub, so the backend is **not** exercised.
- **REAL local Supabase + real API browser** (`npm run e2e:real`): described next.
- **REAL local-stack suite** (`npm run e2e:real`, `e2e/real-supabase/run.mjs`): drives the built app against a LOCAL Supabase stack (real GoTrue + Mailpit) and the real Spring Boot API: registration, verification
  link read from the mail catcher, unverified sign-in rejection, resend, sign-in, persistence across reload, cookie session (no token in localStorage), revoked session, sign-out, wrong password, forgot/reset
  (old password rejected, used link rejected, link opened in a different browser), session refresh from an expired access token, already-registered privacy, admin gating with a real customer vs a real staff member vs anonymous, old-form fields absent on every auth route, requests targeting the configured Supabase URL, legacy URL redirects, guest pages. Requires the env listed in the file header.
  It is **not** a hosted-Supabase test.
- Unit tests use a **mocked** Supabase client and mocked `fetch` (`src/lib/auth/auth.test.ts`, `src/lib/api/http.test.ts`): they prove our logic (error mapping, access
  decisions, request shapes, store transitions). They **do not** prove a real Supabase project accepts the calls.
- The stub (`e2e/stub-supabase/stub.mjs`) is test-only code and never part of the app. **It is a mock**; the real-stack suite above is what proves behavior against real GoTrue.

## Security headers, CSP, cookies
The web app sends a Content-Security-Policy and the other security headers on every response (`src/lib/security`), marks the auth cookies `Secure` over HTTPS (`src/lib/auth/cookie-options.ts`, `SECURITY_HTTPS_ONLY`) and ships `scripts/scan-bundle-secrets.mjs` (run it after `npm run build`).
Controls, the local verification evidence, what was NOT verified (hosted Supabase, real R2, TLS) and the hosted hardening checklist are in `../ana-depot-api/docs/security.md`.
