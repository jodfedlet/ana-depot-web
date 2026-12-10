import { LOCALE_COOKIE, LOCALE_STORAGE_KEY, type Locale, isLocale, negotiateLocale } from "./config";

/**
 * Which language the interface uses, in order: the language the person chose (this includes one named by an old `/fr/...` bookmark or an e-mail's `?lang=`),
 * the choice saved from an earlier visit, the browser's languages (first visit only), English. For a signed-in person the account preference stored by the
 * API is applied on top (src/i18n/account-locale.ts).
 */

/** The saved choice. The cookie is read too: it is where earlier releases kept it. */
export function readSavedLocale(): Locale | null {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    /* storage blocked: the cookie may still answer */
  }
  const cookie = typeof document === "undefined" ? "" : document.cookie;
  const saved = cookie.split(";").map((c) => c.trim().split("=")).find(([k]) => k === LOCALE_COOKIE)?.[1];
  return isLocale(saved) ? saved : null;
}

export function saveLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    /* storage blocked: the cookie still remembers it */
  }
  if (typeof document !== "undefined") document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

export function initialLocale(
  saved: Locale | null = typeof window === "undefined" ? null : readSavedLocale(),
  languages: readonly string[] = typeof navigator === "undefined" ? [] : navigator.languages ?? [],
): Locale {
  return saved ?? negotiateLocale(languages);
}
