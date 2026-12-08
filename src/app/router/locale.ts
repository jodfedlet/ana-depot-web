import { LOCALE_COOKIE, type Locale, defaultLocale, isLocale, negotiateLocale } from "../../i18n/config.ts";

/**
 * The language a visitor without a locale in the URL is sent to (replaces the previous server proxy, same order): the saved choice (cookie written by the
 * language selector), then the browser's languages (a suggestion only), then the default language.
 */
export function preferredLocale(cookie: string = typeof document !== "undefined" ? document.cookie : "", languages: readonly string[] = typeof navigator !== "undefined" ? navigator.languages ?? [] : []): Locale {
  const saved = cookie.split(";").map((c) => c.trim().split("=")).find(([k]) => k === LOCALE_COOKIE)?.[1];
  if (isLocale(saved)) return saved;
  return languages.length ? negotiateLocale(languages.map((l, i) => `${l};q=${(1 - i * 0.1).toFixed(1)}`).join(",")) : defaultLocale;
}

/** Old (removed) auth URLs -> the Supabase UI block routes. Bookmarks and old e-mails keep working (previously next.config `redirects()`). */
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
 * Top-level paths that exist WITHOUT a locale prefix only to be redirected to one (bookmarks, old links, the manifest's `start_url` "/"). The static host serves the
 * app shell for exactly these (plus `/fr/**` and `/ht/**`), so the app can add the visitor's language; every other path — `/api/**` in particular — is a real 404.
 */
export const BARE_APP_SEGMENTS = [
  "products", "categories", "search", "cart", "reserve", "reservations", "account", "auth", "admin", "info", "payment", "embed",
  "login", "sign-in", "register", "sign-up", "forgot-password", "reset-password", "verify-email",
] as const;

/** `/products?x=1#y` -> `/fr/products?x=1#y` (legacy auth paths mapped on the way). */
export function withLocale(locale: Locale, pathname: string, search = "", hash = ""): string {
  const legacy = LEGACY_AUTH_PATHS[pathname.replace(/\/+$/, "")];
  if (legacy) {
    const [path, query] = legacy.split("?");
    const merged = new URLSearchParams(query);
    new URLSearchParams(search).forEach((v, k) => merged.set(k, v));
    const qs = merged.toString();
    return `/${locale}${path}${qs ? `?${qs}` : ""}${hash}`;
  }
  return `/${locale}${pathname === "/" ? "" : pathname}${search}${hash}`;
}
