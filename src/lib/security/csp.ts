/**
 * Content-Security-Policy for the storefront + administration, built from deployment configuration (no hand-edited strings per environment).
 *
 * What is allowed, and why:
 *  - `connect-src`: the app itself, the configured Supabase project (Auth), direct Spring Boot API origin and the asset origin(s).
 *    Admin image uploads are a browser `PUT` to a presigned object-store URL, so the object store is in `connect-src` too: `VITE_UPLOAD_ORIGINS`, the EXACT origin(s)
 *    the API presigns for (Cloudflare R2, path-style: `https://<account-id>.r2.cloudflarestorage.com`). No default and no wildcard: a wildcard would allow any R2 account.
 *    Error reports go to the origin of `VITE_SENTRY_DSN`, when there is one.
 *  - `img-src`: the app, `data:`/`blob:` (seller upload previews) and the configured asset origin(s) (`VITE_ASSET_ORIGINS`, the public R2/CDN domain the API serves
 *    product images from). If no asset origin is configured, production falls back to `https:` (images cannot run code) and the build prints a warning.
 *  - `script-src 'self'` in production: the static build ships NO inline executable script (only `src=` modules, and JSON-LD data blocks that `script-src`
 *    does not govern), and the app never creates one (no `dangerouslySetInnerHTML`, no `eval`/`new Function`, no inline event handlers). `'unsafe-inline'` was
 *    removed on 2026-12-08 (it was inherited from the Next.js app, whose streamed server HTML needed inline scripts); `check:architecture` and csp.test.ts keep it out.
 *    Development only: `'unsafe-inline'` (the React plugin's inline Fast Refresh preamble) and `'unsafe-eval'` (React debugging); `ws:` (HMR).
 *    `style-src` keeps `'unsafe-inline'`: React `style={...}` attributes and the Tailwind runtime-free build still emit inline style attributes; styles cannot run code.
 *  - `worker-src 'self'` / `manifest-src 'self'`: the service worker and web manifest must be same-origin.
 */
export interface CspInput {
  /** `VITE_SUPABASE_URL` */
  supabaseUrl?: string;
  /** `VITE_API_BASE_URL`: the public Spring Boot origin used by browser API calls */
  apiUrl?: string;
  /** `VITE_ASSET_ORIGINS`: comma-separated origins images are served from */
  assetOrigins?: string;
  /** `VITE_UPLOAD_ORIGINS`: comma-separated origins presigned uploads go to; empty = no upload origin is allowed */
  uploadOrigins?: string;
  /** `VITE_SENTRY_DSN`: error reports go to its origin; empty = none is allowed */
  sentryDsn?: string;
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
  // A host name with a `*` is not a configured origin: drop it, so the policy can never be widened to a whole provider by one env value.
  const uploads = assetOriginsOf(input.uploadOrigins).filter((o) => !o.includes("*"));
  const connect = ["'self'", ...uniq([supabase, api, ...assets, ...uploads, originOf(input.sentryDsn)]), ...(dev ? ["ws:", "wss:"] : [])];
  const img = ["'self'", "data:", "blob:", ...(assets.length ? assets : dev ? [] : ["https:"])];
  // In development the local object store is plain http on loopback: allow loopback images so product photos render.
  if (dev) img.push("http://127.0.0.1:*", "http://localhost:*");

  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", ...(dev ? ["'unsafe-inline'", "'unsafe-eval'"] : [])]],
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
    ["frame-src", ["'none'"]],
  ];
  const parts = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  if (input.httpsOnly) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}
