"use client";

import { PackageSearch } from "lucide-react";
import { LanguageSelector } from "@/i18n/language-selector";
import { Link } from "@/i18n/link";
import { useT } from "@/i18n/provider";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { siteConfig } from "@/config/site";
import { SearchBox } from "@/features/search/search-box";
import { AccountLink } from "./account-link";
import { CartLink } from "./cart-link";
import { MobileNav } from "./mobile-nav";
import { MobileSearch } from "./mobile-search";
import { useNavItems } from "./use-nav-items";
import { Wordmark } from "./wordmark";

export function Header() {
  const t = useT();
  const { mode } = usePaymentCapabilities();   // the announcement states only what the backend says can be paid right now
  const nav = useNavItems();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 shadow-card backdrop-blur supports-[backdrop-filter]:bg-canvas/85">
      {siteConfig.showAnnouncement && (
        <div className="bg-brand-900 text-white">
          <p className="container-page text-caption flex min-h-9 flex-wrap items-center justify-center gap-x-2 py-1.5 text-center">
            <span>{t(mode === "both" ? "announcement.messageBoth" : mode === "closed" ? "announcement.messageClosed" : "announcement.message")}</span>
            <Link href={siteConfig.announcementHref} className="font-semibold text-white underline decoration-brand-200 underline-offset-2 hover:decoration-white">
              {t("announcement.link")}
            </Link>
          </p>
        </div>
      )}
      <div className="container-page flex h-16 items-center gap-1 sm:gap-3 lg:h-[4.5rem] lg:gap-6">
        <MobileNav />
        <Wordmark className="mr-auto lg:mr-2" />
        <div className="hidden max-w-xl flex-1 lg:block">
          <SearchBox />
        </div>
        <div className="flex items-center gap-0.5 sm:gap-1 lg:ml-auto lg:gap-2">
          <LanguageSelector className="mr-1" />
          <MobileSearch />
          <AccountLink />
          <CartLink />
        </div>
      </div>
      <nav aria-label={t("nav.main")} className="hidden border-t border-line bg-surface/60 lg:block">
        <ul className="container-page flex items-center gap-0.5 overflow-x-auto whitespace-nowrap">
          {nav.map((item, i) => (
            <li key={item.href} className="flex items-center">
              {/* fixed shortcuts first (all, new, wholesale), then the categories after a hairline */}
              {i === 3 && <span aria-hidden className="mx-2 h-5 w-px bg-line-strong" />}
              <Link href={item.href} className="text-label relative inline-flex min-h-11 items-center px-3 text-ink-soft transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:scale-x-0 after:rounded-full after:bg-brand-700 after:transition-transform hover:text-ink hover:after:scale-x-100">
                {item.href.includes("wholesale") && <span aria-hidden className="mr-1.5 size-1.5 rounded-full bg-accent-600" />}
                {item.label}
              </Link>
            </li>
          ))}
          <li className="ml-auto shrink-0 pl-4">
            <Link href="/reservations" className="text-label inline-flex min-h-11 items-center gap-2 px-3 font-semibold text-brand-700 underline-offset-4 hover:underline">
              <PackageSearch aria-hidden className="size-4" />
              {t("nav.trackReservation")}
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
