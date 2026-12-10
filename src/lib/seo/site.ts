import { appEnv } from "../../core/config/env.ts";

/** The two values the origin depends on, read from the build configuration by default (an explicit record is passed at build time and in tests). */
type SiteEnv = { VITE_SITE_URL?: string; NODE_ENV?: string };
const fromBuild = (): SiteEnv => {
  const env = appEnv();
  return { VITE_SITE_URL: env.siteUrl, NODE_ENV: env.production ? "production" : "development" };
};

/**
 * The public origin of the storefront (`VITE_SITE_URL`, e.g. https://www.example.com): canonical URLs, Open Graph URLs, the sitemap and
 * robots.txt are all built from it. It is a DEPLOYMENT value (the business owner's domain): nothing here guesses a domain. Without it, development falls back to
 * the page's own origin (the Vite dev server); production emits no absolute URLs at all (relative canonicals would be wrong) and the build prints a warning.
 */
export function siteOrigin(env: SiteEnv = fromBuild()): string | null {
  const raw = env.VITE_SITE_URL?.trim();
  if (raw) {
    try {
      const u = new URL(raw);
      if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
    } catch {
      /* fall through */
    }
    return null;
  }
  if (env.NODE_ENV === "production") return null;
  return typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";
}

/** An absolute URL on the site (`/products` -> `https://shop.example/products`), or null when the site origin is not configured. One URL per page, in every language. */
export function absoluteUrl(path: string, origin: string | null = siteOrigin()): string | null {
  if (!origin) return null;
  return `${origin}${path === "" || path === "/" ? "/" : path.startsWith("/") ? path : `/${path}`}`;
}

/** Build-time hints printed once by vite.config.ts. */
export function seoWarnings(env: SiteEnv): string[] {
  return siteOrigin(env) === null && env.NODE_ENV === "production"
    ? ["VITE_SITE_URL is not set (or invalid): canonical URLs, Open Graph URLs and the sitemap are omitted. Set it to the public https origin."]
    : [];
}
