import { buildCsp, assetOriginsOf, embedFrameAncestors, uploadOriginsOf } from "./csp";

export interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

/** `true`/`1` (case-insensitive). */
const flag = (v: string | undefined) => /^(1|true|yes)$/i.test(v?.trim() ?? "");

const STRIPPED_LOCALE = "/:locale(fr|ht)";

/**
 * Pages whose HTML is for ONE person (administration, account, sign-in/recovery flows, reservation tracking): never stored by a shared cache or the service worker.
 * The static shells carry no personal data (it is fetched client-side with the session token), but a CDN or proxy must not keep them either.
 */
export const PRIVATE_PAGE_SOURCES = [`${STRIPPED_LOCALE}/admin/:path*`, `${STRIPPED_LOCALE}/account/:path*`, `${STRIPPED_LOCALE}/auth/:path*`, `${STRIPPED_LOCALE}/reservations/:path*`, `${STRIPPED_LOCALE}/payment/:path*`];

/**
 * Security headers for the static Pages deployment, built from the environment at BUILD time.
 *  - `SECURITY_HTTPS_ONLY=true`: the deployment is HTTPS-only -> HSTS and `upgrade-insecure-requests`. HSTS is meaningless (and ignored) over plain http, and
 *    `upgrade-insecure-requests` would break the local http verification stack, so both are opt-in.
 *  - `SECURITY_CSP_REPORT_ONLY=true`: send the policy as Report-Only (observe violations in the browser console without blocking). Enforced by default.
 */
export function securityHeaders(env: Record<string, string | undefined> = process.env, development = env.NODE_ENV === "development"): HeaderRule[] {
  const httpsOnly = flag(env.SECURITY_HTTPS_ONLY);
  const csp = buildCsp({
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    apiUrl: env.NEXT_PUBLIC_API_BASE_URL,
    assetOrigins: env.NEXT_PUBLIC_ASSET_ORIGINS,
    uploadOrigins: env.NEXT_PUBLIC_UPLOAD_ORIGINS,
    development,
    httpsOnly,
  });
  const cspName = flag(env.SECURITY_CSP_REPORT_ONLY) ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
  const shared = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    ...(httpsOnly ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
  ];
  // The Pages finalizer emits X-Frame-Options only for routes that are not allowed to be embedded.
  const headers = [
    { key: cspName, value: csp },
    ...shared,
  ];
  const embedCsp = buildCsp({
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    apiUrl: env.NEXT_PUBLIC_API_BASE_URL,
    assetOrigins: env.NEXT_PUBLIC_ASSET_ORIGINS,
    uploadOrigins: env.NEXT_PUBLIC_UPLOAD_ORIGINS,
    development,
    httpsOnly,
    frameAncestors: embedFrameAncestors(env.EMBED_ALLOWED_ORIGINS),
  });
  // Embed routes receive this policy in their route-specific Pages rule.
  const embedHeaders = [{ key: cspName, value: embedCsp }, ...shared];
  return [
    { source: "/:locale(fr|ht)/embed/:path*", headers: embedHeaders },
    { source: "/:path*", headers },
    ...PRIVATE_PAGE_SOURCES.map((source) => ({ source, headers: [{ key: "Cache-Control", value: "private, no-store" }] })),
  ];
}

/** Build-time hint (printed once): without asset origins the production image policy is the broader `https:` fallback. */
export function securityWarnings(env: Record<string, string | undefined> = process.env): string[] {
  const out: string[] = [];
  if (assetOriginsOf(env.NEXT_PUBLIC_ASSET_ORIGINS).length === 0 && env.NODE_ENV === "production") out.push("NEXT_PUBLIC_ASSET_ORIGINS is not set: img-src falls back to https:. Set it to the public image domain (R2/CDN).");
  if (uploadOriginsOf(env.NEXT_PUBLIC_UPLOAD_ORIGINS).length === 0 && env.NODE_ENV === "production") out.push("NEXT_PUBLIC_UPLOAD_ORIGINS is not set: the browser will block product image and receipt uploads. Set it to the exact object storage upload origin.");
  if (env.NEXT_PUBLIC_CHECKOUT_TEST_ORIGIN?.trim() && env.NODE_ENV === "production") out.push("NEXT_PUBLIC_CHECKOUT_TEST_ORIGIN is set: the checkout redirect check also allows that origin. Local verification only; never set it in a deployed build.");
  return out;
}
