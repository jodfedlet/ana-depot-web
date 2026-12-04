/**
 * Content-Security-Policy for the storefront + administration, built from deployment configuration (no hand-edited strings per environment).
 *
 * What is allowed, and why:
 *  - `connect-src`: the app itself, the configured Supabase project (Auth), direct Spring Boot API origin, the asset origin(s) and the exact upload origin(s).
 *  - `img-src`: the app, `data:`/`blob:` (seller upload previews) and the configured asset origin(s) (`NEXT_PUBLIC_ASSET_ORIGINS`, the public R2/CDN domain the API serves
 *    product images from). If no asset origin is configured, production falls back to `https:` (images cannot run code) and the build prints a warning.
 *  - `script-src 'self' 'unsafe-inline'`: a deliberate, documented trade-off. A nonce would force every page to render dynamically and defeats Partial Prerendering /
 *    the static HTML shell that the SEO and performance requirements depend on (see docs/security.md). It is compensated by: no `dangerouslySetInnerHTML` anywhere,
 *    React escaping, no third-party scripts, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, a closed `connect-src` and `frame-ancestors 'none'`.
 *    `'unsafe-eval'` exists ONLY in development (React debugging); `ws:` only in development (HMR).
 *  - `frame-src blob:`: the PDF receipt preview. No other frame source; who may frame this site is `frame-ancestors`.
 *  - `worker-src 'self'` / `manifest-src 'self'`: the service worker and web manifest must be same-origin.
 */
export interface CspInput {
  /** `NEXT_PUBLIC_SUPABASE_URL` */
  supabaseUrl?: string;
  /** `NEXT_PUBLIC_API_BASE_URL`: the public Spring Boot origin used by browser API calls */
  apiUrl?: string;
  /** `NEXT_PUBLIC_ASSET_ORIGINS`: comma-separated origins images are served from */
  assetOrigins?: string;
  /** `NEXT_PUBLIC_UPLOAD_ORIGINS`: comma-separated exact origins the browser sends files to and reads private files from with short-lived URLs (the R2 S3 endpoint) */
  uploadOrigins?: string;
  development?: boolean;
  /** The site is served over HTTPS (adds `upgrade-insecure-requests`). Off for plain-http local development. */
  httpsOnly?: boolean;
  /** Who may frame the page. Omitted means nobody (`'none'`). */
  frameAncestors?: string[];
}

/** The origin (scheme://host[:port]) of a URL, or null for anything that is not an http(s) URL. A path, query or credentials never reach the policy. */
export function originOf(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const u = new URL(value.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

const uniq = (items: (string | null)[]): string[] => [...new Set(items.filter((x): x is string => !!x))];

export function assetOriginsOf(raw: string | undefined): string[] {
  return uniq((raw ?? "").split(",").map(originOf));
}

/** Exact origins only: a wildcard, a path or anything that is not a bare http(s) origin stops the build rather than widening (or silently breaking) the policy. */
export function uploadOriginsOf(raw: string | undefined): string[] {
  const values = (raw ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  return uniq(values.map((value) => {
    const origin = originOf(value);
    if (!origin || value.includes("*") || value.replace(/\/$/, "").toLowerCase() !== origin) {
      throw new Error(`NEXT_PUBLIC_UPLOAD_ORIGINS must list exact origins such as https://<account-id>.r2.cloudflarestorage.com (no wildcard, no path): "${value}" is not one`);
    }
    return origin;
  }));
}

/** Parents allowed to frame `/embed/*`. Always includes `'self'`. Other values must be http(s) origins (`EMBED_ALLOWED_ORIGINS`). */
export function embedFrameAncestors(raw: string | undefined): string[] {
  return uniq(["'self'", ...assetOriginsOf(raw)]);
}

export function buildCsp(input: CspInput): string {
  const dev = !!input.development;
  const supabase = originOf(input.supabaseUrl);
  const api = originOf(input.apiUrl);
  const assets = assetOriginsOf(input.assetOrigins);

  // The asset origins are also `connect-src`: the service worker (src/pwa/sw.js) fetches images with fetch(), which is governed by connect-src, not img-src
  // (without it every product image failed with ERR_FAILED once the worker was active). Read-only public origin(s) the deployment owns.
  // The upload origins are `connect-src` ONLY: direct uploads (XHR) and private downloads (fetch). Nothing is loaded from them as an image, script or frame.
  const connect = ["'self'", ...uniq([supabase, api, ...assets, ...uploadOriginsOf(input.uploadOrigins)]), ...(dev ? ["ws:", "wss:"] : [])];
  const img = ["'self'", "data:", "blob:", ...(assets.length ? assets : dev ? [] : ["https:"])];
  // In development the local object store is plain http on loopback: allow loopback images so product photos render.
  if (dev) img.push("http://127.0.0.1:*", "http://localhost:*");

  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", img],
    ["font-src", ["'self'", "data:"]],
    ["connect-src", connect],
    ["worker-src", ["'self'"]],
    ["manifest-src", ["'self'"]],
    ["media-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", input.frameAncestors?.length ? input.frameAncestors : ["'none'"]],
    ["frame-src", ["blob:"]],   // only the PDF receipt preview, whose blob: URL is made from an authorized download (lib/payments/receipt-preview.ts)
  ];
  const parts = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  if (input.httpsOnly) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}
