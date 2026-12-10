/**
 * Supported UI languages: `ht` = Kreyòl ayisyen, `fr` = Français, `en` = English. The language is APPLICATION STATE, never part of a URL
 * (src/i18n/locale-store.ts holds it, src/i18n/preference.ts decides and persists it).
 */
export const locales = ["fr", "ht", "en"] as const;
export type Locale = (typeof locales)[number];
/** Used when neither a saved choice nor the browser's languages name a supported language. */
export const defaultLocale: Locale = "en";

/**
 * The languages the STORE writes its own content in (product and category names, pickup instructions: `LText`). English is an interface language only:
 * content shown to an English reader falls back to French (src/lib/localized.ts).
 */
export const contentLocales = ["fr", "ht"] as const;
export type ContentLocale = (typeof contentLocales)[number];

export const LOCALE_COOKIE = "ana_locale";
export const LOCALE_STORAGE_KEY = "ana.locale";

export const localeNames: Record<Locale, { native: string; short: string; code: string }> = {
  fr: { native: "Français", short: "Français", code: "FR" },
  ht: { native: "Kreyòl ayisyen", short: "Kreyòl", code: "HT" },
  en: { native: "English", short: "English", code: "EN" },
};

export const isLocale = (value: string | undefined | null): value is Locale =>
  !!value && (locales as readonly string[]).includes(value);

/** The first supported language of a browser's preference list (`navigator.languages`, most wanted first). */
export function negotiateLocale(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const base = tag.trim().toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return defaultLocale;
}
