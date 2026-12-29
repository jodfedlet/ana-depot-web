import { locales } from "../../i18n/config.ts";
import { PRIVATE_PATHS } from "../seo/head.ts";
import { assetOriginsOf, buildCsp, embedFrameAncestors } from "./csp.ts";

const NOINDEX = "noindex, nofollow";
/** Cloudflare static assets apply at most 100 `_headers` rules (csp.test.ts keeps the generated file under it). */
export const MAX_HEADER_RULES = 100;

/** `true`/`1`/`yes` (case-insensitive). */
const flag = (v: string | undefined) => /^(1|true|yes)$/i.test(v?.trim() ?? "");

export type BuildEnv = Record<string, string | undefined>;

/**
 * Paths whose HTML is for ONE person (administration, account, sign-in/recovery flows, reservation tracking, payment return): never stored by a shared cache.
 * The static shells carry no personal data (it is fetched client-side with the session token), but a CDN or proxy must not keep them either.
 */
export const PRIVATE_PAGE_PREFIXES = ["admin", "account", "auth", "reservations", "payment"] as const;

export interface HeaderRule {
  path: string;
  headers: [name: string, value: string][];
  /** Headers of a broader rule this one removes before adding its own (Cloudflare `! Name`; a host without that cannot express it). */
  detach?: string[];
}

const cspInput = (env: BuildEnv, development: boolean) => ({
  supabaseUrl: env.VITE_SUPABASE_URL, apiUrl: env.VITE_API_BASE_URL, assetOrigins: env.VITE_ASSET_ORIGINS, uploadOrigins: env.VITE_UPLOAD_ORIGINS, sentryDsn: env.VITE_SENTRY_DSN, development, httpsOnly: flag(env.SECURITY_HTTPS_ONLY),
});

/**
 * The same policy for a `<meta http-equiv>` in every built page, so it applies on ANY static host, including one that ignores the header files. A meta policy
 * cannot express `frame-ancestors` (framing protection needs the real header). `null` in report-only mode: a meta policy cannot be report-only.
 */
export function buildMetaCsp(env: BuildEnv): string | null {
  if (flag(env.SECURITY_CSP_REPORT_ONLY)) return null;
  return buildCsp(cspInput(env, false)).split("; ").filter((d) => !d.startsWith("frame-ancestors ")).join("; ");
}

/**
 * The static host's response headers, generated at BUILD time from the environment, as data: each host gets them in its own form (vite/hosting.ts writes
 * Cloudflare's `_headers` and the manifest that scripts/render-configure.mjs applies to Render).
 *  - every response: CSP (`connect-src` = self + Supabase + the ONE Spring Boot API origin + asset and upload origins + Sentry's when configured), nosniff, Referrer-Policy,
 *    Permissions-Policy, COOP, X-Frame-Options DENY, and HSTS when `SECURITY_HTTPS_ONLY=true`;
 *  - `/embed/*`: the CSP and X-Frame-Options are replaced by a policy whose `frame-ancestors` is `'self'` + `EMBED_ALLOWED_ORIGINS`;
 *  - hashed assets: immutable for a year; HTML and the service worker: revalidated on every load, so a deployment is picked up at once;
 *  - private pages: `private, no-store`; the former `/fr/...`, `/ht/...`, `/en/...` addresses are never indexed.
 * `SECURITY_CSP_REPORT_ONLY=true` sends the policy as Report-Only (observe, do not block).
 */
export function headerRules(env: BuildEnv, development = false): HeaderRule[] {
  const common = cspInput(env, development);
  const csp = buildCsp(common);
  const embedCsp = buildCsp({ ...common, frameAncestors: embedFrameAncestors(env.EMBED_ALLOWED_ORIGINS) });
  const cspName = flag(env.SECURITY_CSP_REPORT_ONLY) ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
  const revalidate: [string, string][] = [["Cache-Control", "no-cache"]];

  return [
    {
      path: "/*",
      headers: [
        [cspName, csp],
        ["X-Content-Type-Options", "nosniff"],
        ["Referrer-Policy", "strict-origin-when-cross-origin"],
        ["Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()"],
        ["Cross-Origin-Opener-Policy", "same-origin"],
        ["X-DNS-Prefetch-Control", "off"],
        ["X-Frame-Options", "DENY"],
        ...(common.httpsOnly ? ([["Strict-Transport-Security", "max-age=63072000; includeSubDomains"]] as [string, string][]) : []),
      ],
    },
    // the former `/fr/embed/*` addresses too: partner pages still frame them, and the redirect runs inside the frame
    ...["", ...locales.map((l) => `/${l}`)].map((prefix) => ({ path: `${prefix}/embed/*`, detach: [cspName, "X-Frame-Options"], headers: [[cspName, embedCsp], ["X-Robots-Tag", NOINDEX]] as [string, string][] })),
    { path: "/assets/*", headers: [["Cache-Control", "public, max-age=31536000, immutable"]] },
    { path: "/sw.js", headers: [["Cache-Control", "no-cache, max-age=0, must-revalidate"], ["Service-Worker-Allowed", "/"]] },
    ...["/", "/index.html", "/products", "/products/*", "/categories", "/categories/*", "/info/*"].map((path) => ({ path, headers: revalidate })),
    // Former locale-prefixed addresses: they only redirect, and are never canonical.
    ...locales.flatMap((l) => [`/${l}`, `/${l}/*`]).map((path) => ({ path, headers: [...revalidate, ["X-Robots-Tag", NOINDEX] as [string, string]] })),
    // Private sections: never stored, never indexed. Every other robots-disallowed section (PRIVATE_PATHS: reserve, cart, search, embed) is also `noindex` at the
    // HTTP level, because a crawler that does not run JavaScript would otherwise see no `noindex` (robots.txt alone does not keep a linked URL out of an index).
    ...PRIVATE_PATHS.map((p) => p.slice(1)).flatMap((p) => {
      const headers: [string, string][] = [...((PRIVATE_PAGE_PREFIXES as readonly string[]).includes(p) ? ([["Cache-Control", "private, no-store"]] as [string, string][]) : []), ["X-Robots-Tag", NOINDEX]];
      // `/embed/*` already has its own rule above (one rule per path: Cloudflare must not see the same path twice).
      return [{ path: `/${p}`, headers }, ...(p === "embed" ? [] : [{ path: `/${p}/*`, headers }])];
    }),
  ];
}

/** Cloudflare Workers static assets' `_headers` file. */
export function buildHeadersFile(env: BuildEnv, development = false): string {
  const rules = headerRules(env, development).map((r) => [r.path, ...(r.detach ?? []).map((n) => `  ! ${n}`), ...r.headers.map(([n, v]) => `  ${n}: ${v}`)].join("\n"));
  return `# Generated at build time (src/lib/security/headers.ts). Do not edit dist/_headers by hand.\n${rules.join("\n")}\n`;
}

/** Build-time hints (printed once): without asset origins the production image policy is the broader `https:` fallback. */
export function securityWarnings(env: BuildEnv, production = true): string[] {
  const out: string[] = [];
  if (assetOriginsOf(env.VITE_ASSET_ORIGINS).length === 0 && production) out.push("VITE_ASSET_ORIGINS is not set: img-src falls back to https:. Set it to the public image domain (R2/CDN).");
  if (assetOriginsOf(env.VITE_UPLOAD_ORIGINS).length === 0 && production) out.push("VITE_UPLOAD_ORIGINS is not set: the Content-Security-Policy BLOCKS direct image/receipt uploads. Set it to the object store's exact origin (https://<account-id>.r2.cloudflarestorage.com).");
  if (env.VITE_CHECKOUT_TEST_ORIGIN?.trim() && production) out.push("VITE_CHECKOUT_TEST_ORIGIN is set: the checkout redirect check also allows that origin. Local verification only; never set it in a deployed build.");
  if (!flag(env.SECURITY_HTTPS_ONLY) && production) out.push("SECURITY_HTTPS_ONLY is not true: no HSTS header and auth cookies follow the page protocol. Set it for HTTPS deployments.");
  return out;
}
