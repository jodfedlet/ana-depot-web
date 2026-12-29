/**
 * The ONE place that reads the application's public build configuration.
 *
 * Vite inlines `import.meta.env.VITE_*` into the bundle at BUILD time: every value here is PUBLIC (it ships to every visitor) and a change needs a rebuild.
 * Secrets never belong here — the build refuses a Supabase secret/service-role key (vite.config.ts) and the browser app never needs any other secret.
 *
 * `VITE_API_BASE_URL` is the single authoritative Spring Boot origin. Browser API requests are made to it DIRECTLY (absolute URLs, never the page's own
 * origin, never a relative `/api` path, never a frontend proxy). There is no fallback: a missing or malformed value is a configuration error.
 */

export type RawEnv = Record<string, string | boolean | undefined>;

export interface ApiOriginProblem {
  code: "api_origin_missing" | "api_origin_malformed" | "api_origin_not_origin" | "api_origin_insecure" | "api_origin_is_site";
  message: string;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const flag = (v: unknown): boolean => /^(1|true|yes)$/i.test(str(v));

/**
 * Parses an API ORIGIN: http(s), no credentials, no path (other than "/"), no query, no fragment. Returns the normalized origin
 * (`https://api.example.com`, no trailing slash) or undefined.
 */
export function parseApiOrigin(value: string | undefined | null): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/**
 * Validates the API origin for a build/runtime mode. Production requires HTTPS (loopback is tolerated for local production-mode verification only when
 * `allowLoopbackHttp` is set, e.g. the E2E stack). The site's own origin is rejected: the storefront is static and has no API.
 */
export function validateApiOrigin(
  value: string | undefined,
  { production, siteOrigin, allowLoopbackHttp = false }: { production: boolean; siteOrigin?: string | null; allowLoopbackHttp?: boolean },
): { ok: true; origin: string } | { ok: false; problem: ApiOriginProblem } {
  const raw = value?.trim();
  if (!raw) return { ok: false, problem: { code: "api_origin_missing", message: "VITE_API_BASE_URL is required (the public Spring Boot API origin, e.g. https://api.example.com)." } };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, problem: { code: "api_origin_malformed", message: "VITE_API_BASE_URL is not an absolute URL." } };
  }
  const origin = parseApiOrigin(raw);
  if (!origin) return { ok: false, problem: { code: "api_origin_not_origin", message: "VITE_API_BASE_URL must be an http(s) ORIGIN only: no path (do not append /api/v1), query, fragment or credentials." } };
  if (production && url.protocol !== "https:" && !(allowLoopbackHttp && LOOPBACK.test(url.hostname))) {
    return { ok: false, problem: { code: "api_origin_insecure", message: "VITE_API_BASE_URL must use https:// in a production build." } };
  }
  if (siteOrigin && parseApiOrigin(siteOrigin) === origin) {
    return { ok: false, problem: { code: "api_origin_is_site", message: "VITE_API_BASE_URL must not be the storefront's own origin: the static frontend has no API and must never proxy one." } };
  }
  return { ok: true, origin };
}

/** Comma-separated http(s) origins (asset/CDN hosts). Invalid entries are dropped. */
export function originList(raw: unknown): string[] {
  const out = new Set<string>();
  for (const part of str(raw).split(",")) {
    const v = part.trim();
    if (!v) continue;
    try {
      const u = new URL(v);
      if (u.protocol === "https:" || u.protocol === "http:") out.add(u.origin);
    } catch {
      /* dropped */
    }
  }
  return [...out];
}

export interface AppEnv {
  /** Validated Spring Boot API origin, or undefined when the configuration is invalid (see `apiProblem`). */
  apiBaseUrl: string | undefined;
  apiProblem: ApiOriginProblem | null;
  supabaseUrl: string;
  /** Publishable key first, then the legacy anon key. Validated by lib/auth/config.ts. */
  supabaseKey: string;
  /** Public origin of the storefront (canonical URLs, sitemap). */
  siteUrl: string;
  assetOrigins: string[];
  oauthProviders: string;
  apiDebug: boolean;
  checkoutTestOrigin: string;
  /** Where errors go (Sentry's public DSN); empty = nowhere. */
  sentryDsn: string;
  /** The deployment, as every report says it. Anything that does not say `production` is `development`: a build mode says nothing about it. */
  environment: "development" | "production";
  /** The commit this build was made from. */
  release: string;
  /** The Vite dev server (`MODE === "development"`): not a production build, not the unit-test runner (`MODE === "test"`). */
  development: boolean;
  production: boolean;
}

/** Pure: builds the configuration from a raw env object (unit-tested with explicit values). */
export function readEnv(raw: RawEnv): AppEnv {
  const production = raw.PROD === true || raw.MODE === "production";
  const siteUrl = str(raw.VITE_SITE_URL);
  const api = validateApiOrigin(str(raw.VITE_API_BASE_URL), { production, siteOrigin: siteUrl || null, allowLoopbackHttp: flag(raw.VITE_ALLOW_LOOPBACK_HTTP_API) });
  return {
    apiBaseUrl: api.ok ? api.origin : undefined,
    apiProblem: api.ok ? null : api.problem,
    supabaseUrl: str(raw.VITE_SUPABASE_URL),
    supabaseKey: str(raw.VITE_SUPABASE_PUBLISHABLE_KEY) || str(raw.VITE_SUPABASE_ANON_KEY),
    siteUrl,
    assetOrigins: originList(raw.VITE_ASSET_ORIGINS),
    oauthProviders: str(raw.VITE_AUTH_OAUTH_PROVIDERS),
    apiDebug: flag(raw.VITE_API_DEBUG),
    checkoutTestOrigin: str(raw.VITE_CHECKOUT_TEST_ORIGIN),
    sentryDsn: str(raw.VITE_SENTRY_DSN),
    environment: /^prod(uction)?$/i.test(str(raw.VITE_APP_ENV)) ? "production" : "development",
    release: str(raw.VITE_APP_RELEASE),
    development: raw.MODE === "development",
    production,
  };
}

/**
 * The configuration of this build, read from `import.meta.env` on each call (cheap, and it lets unit tests use `vi.stubEnv`).
 * Vite statically replaces `import.meta.env` in the production bundle, so this is a constant object there.
 */
export function appEnv(): AppEnv {
  return readEnv(import.meta.env as unknown as RawEnv);
}
