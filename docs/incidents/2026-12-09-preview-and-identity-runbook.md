# Runbook: isolated Worker preview, hosted acceptance and administrator identity (incident 2026-12-09)

Owner decisions of 2026-12-09:
- **D1:** Cloudflare Workers is the approved host. `ana-depot-web-spa-dev` is deployed to its isolated `workers.dev` URL first.
  `dev.anadepot.com` is **not** moved by this runbook. The cutover is a separate, authorized step ([../deployment.md](../deployment.md) section 5).
- **D3:** the existing administrator is verified as it is. No duplicate user is created and no role is granted automatically.

Updated the same day for the single-address change (no `/fr`, `/ht`, `/en` in any URL): see [2026-12-09-admin-access.md](2026-12-09-admin-access.md), which also holds the
alternative of keeping Render by applying its rules (`scripts/render-configure.mjs`). Deploy the API change **before** the web build.

Every step needs access that the repository does not hold: a Cloudflare login, Heroku config of the dev API, the Supabase dashboard, Google accounts, and R2 keys. The owner
runs the steps. A check is **verified** only when it has been run against the hosted system and its output recorded below. Nothing here is verified yet:
no preview exists.

Placeholders are written `<like-this>` and are never invented:
- `<workers-subdomain>`: the account's workers.dev subdomain, shown in Cloudflare → Workers & Pages → Overview, and in the URL that `wrangler deploy` prints.
- `<dev-publishable-key>`: the dev project's **publishable** key (Supabase → Project Settings → API keys). It is public, but it is not stored in this repository.
- `<asset-origin>`: the public R2/CDN image origin, if images are served from one. Otherwise leave `VITE_ASSET_ORIGINS` empty.

Fixed values:

```bash
export API=https://ana-depot-api-671ab563217a.herokuapp.com        # dev API (Heroku)
export SUPABASE=https://fkffuvmedrqpttqtrxgt.supabase.co           # dev Supabase project
export DEV=https://dev.anadepot.com                                # permanent development origin (Render today)
```

## 1. Prerequisites

| # | What | How to check |
|---|---|---|
| R1 | Node 24, `npm ci` done in `ana-depot-web` | `node -v` |
| R2 | Cloudflare: a user with **Workers Scripts: Edit** on the account that owns the `anadepot.com` zone | `npx wrangler login` (browser OAuth), then `npx wrangler whoami` shows the account. On a machine without a browser: an API token from the "Edit Cloudflare Workers" template, exported as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the shell only, never written to a file in the repository |
| R3 | Heroku: access to the dev API app's config vars | `heroku config:get ANA_CORS_ALLOWED_ORIGINS -a <dev-api-app>` |
| R4 | Supabase dashboard access to project `fkffuvmedrqpttqtrxgt` | Authentication → URL Configuration opens |
| R5 | Two Google accounts: the administrator's own (linked to the admin e-mail), and one that is **not** staff | |
| R6 | (optional) R2 bucket CORS access, for the image upload check | |

Never use `wrangler deploy --temporary` or a personal account other than the one that owns the zone.

## 2. Build and deploy the preview

```bash
cd ana-depot-web
npm ci
VITE_API_BASE_URL=$API \
VITE_SUPABASE_URL=$SUPABASE \
VITE_SUPABASE_PUBLISHABLE_KEY=<dev-publishable-key> \
VITE_SITE_URL=$DEV \
VITE_ASSET_ORIGINS=<asset-origin> \
SECURITY_HTTPS_ONLY=true PRERENDER_CATALOG=auto \
npm run build
npm run check:architecture && npm run check:bundle-secrets
npx wrangler deploy --config wrangler.dev.jsonc --dry-run    # optional: validates the config and the asset set, uploads nothing
npm run cf:deploy:dev                                         # = wrangler deploy --config wrangler.dev.jsonc
```

- **Expected preview URL:** `https://ana-depot-web-spa-dev.<workers-subdomain>.workers.dev`, as printed by `wrangler deploy`. Set `export PREVIEW=<that URL>`.
- `VITE_SITE_URL` stays the development domain, so the preview serves the same build that the cutover will serve. Canonical links, the sitemap and SEO name
  `dev.anadepot.com`. The auth callbacks are relative, so they stay on the preview.
- This changes nothing on `dev.anadepot.com`, which is a separate DNS record (Render).

## 3. Preview CORS and Supabase redirects (temporary)

The SPA calls Spring Boot directly from the browser, with no proxy. Without the preview origin in the API's CORS list, every API call from the preview fails.
Add these exact values, with no wildcard. Each one is removed when the development cutover is accepted (section 8).

| System | Setting | Change |
|---|---|---|
| Heroku, dev API app | `ANA_CORS_ALLOWED_ORIGINS` (comma-separated) | append `,$PREVIEW`. Keep `https://dev.anadepot.com` |
| Supabase `fkffuvmedrqpttqtrxgt` → Authentication → URL Configuration | Redirect URLs | add `$PREVIEW/auth/callback`. **Site URL unchanged** (`https://dev.anadepot.com`) |
| Google Cloud → OAuth client used by Supabase | Authorized redirect URIs | **no change**: it stays `https://fkffuvmedrqpttqtrxgt.supabase.co/auth/v1/callback`. Google redirects to Supabase, and Supabase redirects to the site |
| R2 bucket CORS (only for check P8) | AllowedOrigins for `PUT` | add `$PREVIEW` |

```bash
heroku config:get ANA_CORS_ALLOWED_ORIGINS -a <dev-api-app>                 # note the current value (rollback)
heroku config:set ANA_CORS_ALLOWED_ORIGINS="<current value>,$PREVIEW" -a <dev-api-app>   # restarts the dynos
# read-only CORS check: the preview is allowed, a foreign origin is not
curl -si -X OPTIONS "$API/api/v1/me" -H "Origin: $PREVIEW" -H "Access-Control-Request-Method: GET" -H "Access-Control-Request-Headers: authorization" | grep -i '^access-control-allow-origin'
curl -si -X OPTIONS "$API/api/v1/me" -H "Origin: https://evil.example" -H "Access-Control-Request-Method: GET" | grep -ci '^access-control-allow-origin'   # expected: 0
```

## 4. Preview acceptance: every line must pass before the cutover is proposed

| # | Check | Command / procedure | Pass condition |
|---|---|---|---|
| P1 | Hosted smoke | `npm run smoke:hosted -- $PREVIEW --api=$API` | exit 0, every check. Covers: every route 200 with the shell; former `/fr|ht|en` addresses; real 404s; `/api/*` 404; CSP whose `connect-src` names the API; `no-store` on private sections; immutable assets; `_redirects`/`_headers` not served as files |
| P2 | Auth routes and callback navigation (direct load) | `for p in auth/login 'auth/login?next=%2Fadmin' auth/callback 'auth/callback?code=x' account admin admin/dashboard; do curl -s -o /dev/null -w "%{http_code} $p\n" "$PREVIEW/$p"; done` (the same set as `e2e/journeys/auth-access.spec.ts`) | every line is `200` |
| P3 | CSP in the browser | open `$PREVIEW/products`, DevTools → Console and Network | no CSP violation; API calls go to `$API` and return 200 (proves CORS) |
| P4 | Service worker | DevTools → Application → Service workers on `$PREVIEW`; reload `/admin` and `/account` | `sw.js` is active; the private pages come from the network (`no-store`), not from the SW cache |
| P5 | Real Google, **staff** | `HOSTED_URL=$PREVIEW EXPECT=staff METHOD=google LOCALE=fr npm run e2e:hosted:google` (sign in with the administrator's Google account) | all PASS, including 6b (`/me` `staff=true`, permissions > 0) and 6d (`/api/v1/admin/*` reads 200 with a bearer token) |
| P6 | Real e-mail, **staff** | `HOSTED_URL=$PREVIEW EXPECT=staff METHOD=email LOCALE=ht npm run e2e:hosted:google` (you type the e-mail and password; the script never reads them) | all PASS, and the printed **identity fingerprint equals P5's** |
| P7 | Real Google, **customer** | `HOSTED_URL=$PREVIEW EXPECT=customer METHOD=google LOCALE=ht npm run e2e:hosted:google` (the non-staff Google account) | all PASS: `staff=false`, "Aksè refize", no `/api/v1/admin/*` request |
| P8 | Hosted Supabase redirect | P5–P7 checks 2 and 4 | `redirect_to` is `$PREVIEW/auth/callback`; the callback page answers 200 with the shell; the browser lands on `next` |
| P9 | R2 (optional until credentials exist) | admin on `$PREVIEW`: upload a product image | the browser's `PUT` to the presigned R2 URL returns 200 and the image displays. **Recorded as UNVERIFIED** until R2 credentials and bucket CORS exist |

The script `e2e/hosted/google-oauth.mjs` opens a **headed** Chromium and waits up to 5 minutes for the sign-in. It prints only PASS/FAIL lines, request origins, status codes and the
fingerprint, which is a 12-hex SHA-256 prefix of the Supabase user id. It exits 0 when every check passes, 1 when any check fails, and 2 on a usage error.

## 5. Administrator identity (D3), read-only

The rule: a Google sign-in is the administrator **only** if Supabase linked it to the SAME user as the e-mail account. Authorization then comes from the backend's
`staff_members` row for that user id. That row is created by `AuthenticatedUserSynchronizer` from **trusted** `app_metadata.roles` containing `admin` (API `be01961`).
`user_metadata` is never trusted.

| # | Where | Check | Pass condition | If it fails |
|---|---|---|---|---|
| I1 | Supabase → Authentication → Users, search for the admin e-mail | number of users | exactly **one** | **stop**. Do not delete or merge here. Report it; linking is an owner decision |
| I2 | that user → Identities | `email` identity | present | — |
| I3 | same | `google` identity on the **same user**, Google e-mail = admin e-mail | present | If Google created a SECOND user, automatic linking did not happen (different or unverified e-mail). Do not give that user a role; linking it or removing the duplicate is an owner decision |
| I4 | same → Raw app metadata | `roles` contains `admin` | yes | The owner sets it in the dashboard. This runbook never sets it |
| I5 | same → Raw user metadata | nothing relies on it | — | The API ignores it |
| I6 | P5 + P6 output | `staff=true`, permissions > 0, fingerprints equal | yes | different fingerprints mean two users (go back to I3) |
| I7 | P5 output, check 6d | `/api/v1/admin/*` reads return 200 | yes | 403 means no active `staff_members` row: check I4, then the API log of the synchronizer for that request's `X-Correlation-Id`. **Never** insert a row by hand |

Never paste a token, cookie, authorization code or the user id into a ticket, log or report. The fingerprint exists for exactly that reason.

## 6. Hosted API authorization (read-only, no credentials)

```bash
for p in me admin/reservations admin/products admin/settings/pickup admin/staff; do
  printf '%s anonymous=%s forged=%s\n' "$p" \
    "$(curl -s -o /dev/null -w '%{http_code}' "$API/api/v1/$p")" \
    "$(curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer x.y.z' "$API/api/v1/$p")"
done
```

Pass: every line `anonymous=401 forged=401`. Verified on 2026-12-09 for `/me` and `/admin/*`. With real tokens: a staff user gets 200 (P5 6d) and a customer gets
`staff=false` with no admin call (P7). The direct HTTP check that a customer gets 403 on staff endpoints runs locally in `e2e/journeys/auth-access.spec.ts`. It is not run against
the hosted API, because that would need a customer's token outside the browser.

## 7. Rollback

| Situation | Action |
|---|---|
| The preview is bad | Nothing on `dev.anadepot.com` changed. Redeploy a fixed build, or `npx wrangler rollback --config wrangler.dev.jsonc` to the previous version |
| The preview is abandoned | Remove the temporary entries of section 3: `heroku config:set ANA_CORS_ALLOWED_ORIGINS="<value noted before>"`, the Supabase Redirect URL, and the R2 CORS origin |
| After a cutover (a separate step) | [../deployment.md](../deployment.md) section 6: remove the custom domain from the Worker and recreate the recorded Render DNS record |

## 8. After acceptance

When P1–P8 and I1–I7 pass, and P9 is recorded as verified or explicitly unverified:
1. Propose the cutover as a separate authorization ([../deployment.md](../deployment.md) section 5).
2. After the cutover is accepted, remove the preview entries of section 3.

The scheduled `hosted-smoke.yml` workflow already targets `https://dev.anadepot.com`. It fails as long as the host serving the domain does not apply the routing and header rules, which is the intended signal
(on 2026-12-09, before the single-address change, 16 of 65 checks passed on Render).

## 9. Results (fill in when run)

| Check | Date | Result | Evidence (no secrets) |
|---|---|---|---|
| Preview URL | | not created | |
| P1–P9 | | not run | |
| I1–I7 | | not run | |
| Section 6 | 2026-12-09 | anonymous 401 / forged 401 on `/me` and `/admin/*` | incident report |
