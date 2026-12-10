import { cn } from "@/lib/cn";
import { type Locale, isLocale, localeNames, locales } from "./config";
import { localeStore } from "./locale-store";
import { useLocale, useT } from "./provider";

/**
 * FR | HT | EN switch. Changing the language changes only the words on screen: the address, the query string, what was typed and the session stay as they are
 * (src/i18n/locale-store.ts). The choice is remembered, and saved to the account when signed in.
 */
export function LanguageSelector({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useT();
  const choose = (next: Locale) => { if (next !== locale) void localeStore.choose(next); };

  return (
    <>
      {/* Phones: a compact native list (three languages do not fit as buttons in the header) */}
      <select
        value={locale}
        onChange={(e) => { if (isLocale(e.target.value)) choose(e.target.value); }}
        aria-label={t("common.language")}
        className={cn("text-caption min-h-11 rounded-control border border-line-strong bg-surface px-2 font-semibold text-ink sm:hidden", className)}
      >
        {locales.map((l) => <option key={l} value={l} lang={l}>{localeNames[l].code}</option>)}
      </select>
      <div role="group" aria-label={t("common.language")} className={cn("hidden rounded-control border border-line-strong bg-surface p-0.5 sm:inline-flex", className)}>
        {locales.map((l) => (
          <button
            key={l}
            type="button"
            lang={l}
            onClick={() => choose(l)}
            aria-pressed={l === locale}
            aria-label={`${localeNames[l].short} — ${localeNames[l].native}`}   /* starts with the visible text (WCAG 2.5.3) */
            title={localeNames[l].native}
            className={cn(
              "text-caption min-h-8 rounded-[0.1875rem] px-2 font-semibold",
              l === locale ? "bg-ink text-white" : "text-ink-soft hover:bg-sand-100 hover:text-ink",
            )}
          >
            {localeNames[l].short}
          </button>
        ))}
      </div>
    </>
  );
}
