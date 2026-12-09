/**
 * Addresses that are not canonical but must keep working (bookmarks, old e-mails, links printed earlier). Pure and dependency-free (relative imports only):
 * the router and the build (which tells the static host which paths exist) both read it.
 */
import { type Locale, isLocale, locales } from "../../i18n/config.ts";

/** Old (removed) auth URLs -> the Supabase UI block routes. */
export const LEGACY_AUTH_PATHS: Record<string, string> = {
  "/login": "/auth/login",
  "/sign-in": "/auth/login",
  "/admin/sign-in": "/auth/login?next=%2Fadmin",
  "/register": "/auth/sign-up",
  "/sign-up": "/auth/sign-up",
  "/forgot-password": "/auth/forgot-password",
  "/reset-password": "/auth/update-password",
  "/verify-email": "/auth/login",
};

/**
 * Other names of a page that exists: each redirects to the one canonical URL. The business calls a reservation an "order" and the reservation form the
 * checkout; the pages keep their established addresses.
 */
export const PATH_ALIASES: Record<string, string> = {
  "/checkout": "/reserve",
  "/account/orders": "/account/reservations",
  "/admin/orders": "/admin/reservations",
  "/admin/orders/:reference": "/admin/reservations/:reference",
};

/** The language prefixes URLs used to carry. */
export const LEGACY_PREFIXES: readonly Locale[] = locales;

/** Merges a target's own query (such as `next=/admin`) with the request's, the request winning. */
function withQuery(target: string, search: string, hash: string): string {
  const [path, query] = target.split("?");
  const merged = new URLSearchParams(query);
  new URLSearchParams(search).forEach((v, k) => merged.set(k, v));
  const qs = merged.toString();
  // keep the request's own encoding when the target adds nothing
  return `${path}${!query && search ? search : qs ? `?${qs}` : ""}${hash}`;
}

/**
 * `/ht/admin/products?page=2` -> `{ to: "/admin/products?page=2", locale: "ht" }`; null for a canonical URL. The result is always a path on THIS site: leading
 * slashes and backslashes of what follows the prefix are collapsed, so `/fr//evil.example` cannot become a protocol-relative redirect.
 */
export function legacyLocaleTarget(pathname: string, search = "", hash = ""): { to: string; locale: Locale } | null {
  const match = /^\/([^/]+)(.*)$/.exec(pathname);
  if (!match || !isLocale(match[1])) return null;
  let rest = `/${match[2].replace(/^[/\\]+/, "")}`.replace(/(.)\/+$/, "$1");
  while (isLocale(rest.split("/")[1])) rest = `/${rest.split("/").slice(2).join("/")}`.replace(/^[/\\]+/, "/");
  return { to: withQuery(LEGACY_AUTH_PATHS[rest] ?? rest, search, hash), locale: match[1] };
}

export const legacyAuthTarget = (from: string, search = "", hash = ""): string => withQuery(LEGACY_AUTH_PATHS[from], search, hash);
