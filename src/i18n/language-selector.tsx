
import { useNavigate } from "react-router";
import { cn } from "@/lib/cn";
import { LOCALE_COOKIE, type Locale, localeNames, locales } from "./config";
import { stripLocale } from "./navigation";
import { useLocale, useT } from "./provider";

/** Cookie write lives outside the component (it is a side effect on the document). */
function persistLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

/** Visible FR | HT switch. Remembers the choice in a cookie (read by the bare-URL language redirect on the next visit, src/app/router/locale-redirect.tsx). */
export function LanguageSelector({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useT();
  const navigate = useNavigate();

  const choose = (next: Locale) => {
    if (next === locale) return;
    persistLocale(next);
    // Read the path at click time (the selector lives in the layout and does not need to re-render on every navigation).
    const rest = stripLocale(window.location.pathname);
    void navigate(`/${next}${rest === "/" ? "" : rest}${window.location.search}${window.location.hash}`, { replace: true });
  };

  const other = locales.find((l) => l !== locale) ?? locale;
  return (
    <>
      {/* Phones: one compact button that switches to the other language (saves header space) */}
      <button
        type="button"
        lang={other}
        onClick={() => choose(other)}
        aria-label={`${localeNames[other].short} — ${t("common.language")} : ${localeNames[other].native}`}   /* starts with the visible text (WCAG 2.5.3) */
        title={localeNames[other].native}
        className={cn("text-caption min-h-9 rounded-full border border-line-strong bg-surface px-2.5 font-semibold text-ink-soft hover:bg-sand-100 sm:hidden", className)}
      >
        {localeNames[other].short}
      </button>
    <div role="group" aria-label={t("common.language")} className={cn("hidden rounded-full border border-line-strong bg-surface p-0.5 sm:inline-flex", className)}>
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
            "text-caption min-h-9 rounded-full px-2.5 font-semibold",
            l === locale ? "bg-brand-700 text-white" : "text-ink-soft hover:bg-sand-100 hover:text-ink",
          )}
        >
          {localeNames[l].short}
        </button>
      ))}
    </div>
    </>
  );
}
