import { PackageSearch } from "lucide-react";
import { useLocation } from "react-router";
import { CurrencySelector } from "@/components/layout/currency-selector";
import { LanguageSelector } from "@/i18n/language-selector";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { siteConfig } from "@/config/site";
import { SearchBox } from "@/features/search/search-box";
import { cn } from "@/lib/cn";
import { AccountLink } from "./account-link";
import { CartLink } from "./cart-link";
import { MobileNav } from "./mobile-nav";
import { useNavItems } from "./use-nav-items";
import { Wordmark } from "./wordmark";

/** Which navigation entry is the page being shown (the address, not the label, decides). */
function useIsCurrent() {
  const { pathname, search } = useLocation();
  const here = new URLSearchParams(search);
  return (href: string) => {
    const [path, query = ""] = href.split("?");
    if (path !== pathname) return false;
    const wanted = [...new URLSearchParams(query)];
    if (!wanted.length) return !here.get("category") && !here.get("wholesale") && !here.get("sort");
    return wanted.every(([k, v]) => here.get(k) === v);
  };
}

/**
 * Phones: the brand row scrolls away and the working row (menu, search, cart) stays. Desktop: a utility strip (tracking, currency, language), then brand, a
 * wide search, account and cart in one row, the departments under it. There is ONE search box and one of each control: the grid only moves them.
 */
export function Header() {
  const t = useT();
  const nav = useNavItems();
  const current = useIsCurrent();
  const announcement = siteConfig.showAnnouncement;
  return (
    <header className="sticky top-[-3.5rem] z-40 border-b border-line bg-canvas lg:top-[-2.75rem]">
      {typeof announcement === "string" && announcement.trim() && (
        <div className="on-deep bg-brand-900 text-white">
          <p className="container-page text-caption flex min-h-9 flex-wrap items-center justify-center gap-x-2 py-1.5 text-center">
            <span>{announcement}</span>
            <Link href={siteConfig.announcementHref} className="font-semibold text-white underline decoration-brand-200 underline-offset-4 hover:decoration-white">{t("announcement.link")}</Link>
          </p>
        </div>
      )}
      {/* Desktop utilities. First on screen and first in the tab order; the strip scrolls away and the working rows stay. */}
      <div className="hidden border-b border-line bg-sand-50 lg:block">
        <div className="container-page flex h-11 items-center justify-end gap-4">
          <Link href="/reservations" className="text-label mr-auto inline-flex min-h-11 items-center gap-2 font-semibold text-brand-700 underline-offset-4 hover:underline">
            <PackageSearch aria-hidden className="size-4" />
            {t("nav.trackReservation")}
          </Link>
          <CurrencySelector />
          <LanguageSelector />
        </div>
      </div>
      <div className="container-page relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 [grid-template-areas:'brand_brand_account'_'menu_search_cart'] lg:grid-cols-[auto_minmax(0,1fr)_auto_auto] lg:gap-x-6 lg:[grid-template-areas:'brand_search_account_cart'] xl:gap-x-10">
        <div className="flex h-14 items-center [grid-area:brand] lg:h-20"><Wordmark /></div>
        <div className="justify-self-end [grid-area:account]"><AccountLink /></div>
        <div className="flex h-14 items-center [grid-area:menu] lg:hidden"><MobileNav /></div>
        <div className="min-w-0 [grid-area:search]"><SearchBox className="static lg:relative lg:max-w-2xl" /></div>
        <div className="justify-self-end [grid-area:cart]"><CartLink /></div>
      </div>
      <div className="hidden border-t border-line lg:block">
        <div className="container-page">
          <nav aria-label={t("nav.main")} className="min-w-0">
            {/* the trailing fade says "there is more" when the departments do not all fit */}
            <ul className="no-scrollbar flex items-center overflow-x-auto whitespace-nowrap pr-6 [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]">
              {nav.map((item, i) => (
                <li key={item.href} className="flex items-center">
                  {/* fixed shortcuts first (all, new, wholesale), then the departments after a hairline */}
                  {i === 3 && <span aria-hidden className="mx-3 h-4 w-px bg-line-strong" />}
                  <Link
                    href={item.href}
                    aria-current={current(item.href) ? "page" : undefined}
                    className={cn("text-label relative inline-flex min-h-12 items-center px-3 first:pl-0 after:absolute after:inset-x-3 after:-bottom-px after:h-[3px] after:bg-ink after:transition-transform", current(item.href) ? "font-semibold text-ink after:scale-x-100" : "text-ink-soft after:scale-x-0 hover:text-ink hover:after:scale-x-100", i === 0 && "pl-0 after:left-0")}
                  >
                    {item.href.includes("wholesale") ? <span className="rounded-[0.1875rem] bg-ochre-100 px-1.5 py-0.5 font-semibold text-ochre-800">{item.label}</span> : <span className="max-w-[13rem] truncate">{item.label}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
