import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router";
import { type Locale, locales } from "./config";
import { useLocale } from "./provider";

/** "/fr/products?x=1" -> "/products?x=1" */
export function stripLocale(pathname: string): string {
  for (const l of locales) {
    if (pathname === `/${l}`) return "/";
    if (pathname.startsWith(`/${l}/`)) return pathname.slice(l.length + 1);
  }
  return pathname;
}

/** Prefix an internal href with the locale. External links, hashes and mailto/tel are untouched. */
export function localizeHref(href: string, locale: Locale): string {
  if (!href.startsWith("/") || href.startsWith("//")) return href;
  return href === "/" ? `/${locale}` : `/${locale}${href}`;
}

/** Router whose push/replace accept locale-less paths ("/products"); the current locale is added. */
export function useLocaleRouter() {
  const navigate = useNavigate();
  const locale = useLocale();
  return useMemo(
    () => ({
      push: (href: string) => void navigate(localizeHref(href, locale)),
      /** `scroll: false` keeps the scroll position (filters, pagination of a list in place). */
      replace: (href: string, options?: { scroll?: boolean }) => void navigate(localizeHref(href, locale), { replace: true, preventScrollReset: options?.scroll === false }),
      back: () => void navigate(-1),
    }),
    [navigate, locale],
  );
}

/** Current path without the locale prefix. */
export function useLocalePathname(): string {
  return stripLocale(useLocation().pathname);
}
