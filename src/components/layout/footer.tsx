
import { Clock, MapPin, Phone } from "lucide-react";
import { infoPages, siteConfig } from "@/config/site";
import { LanguageSelector } from "@/i18n/language-selector";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { useSession } from "@/lib/auth/use-session";
import { useNavItems } from "./use-nav-items";

const heading = "text-eyebrow mb-3 text-brand-200";
const linkCls = "text-label inline-flex min-h-9 items-center font-normal text-brand-100 underline-offset-4 transition-colors hover:text-white hover:underline";

/**
 * Store footer on the deep brand colour: navigation, help pages and the store's live pickup contact (nothing invented: without a configured
 * location it says the details are coming).
 */
export function Footer() {
  const t = useT();
  const nav = useNavItems();
  const { status } = useSession();
  const signedIn = status === "signed_in";
  const { view, loading, error: pickupError } = usePickupView();
  const loc = view?.location?.addressLine ? view.location : null;
  return (
    <footer className="mt-20 bg-brand-900 text-brand-100 sm:mt-28">

      <div className="container-page grid grid-cols-2 gap-x-6 gap-y-10 py-12 lg:grid-cols-[1.3fr_1fr_1fr_1.2fr] lg:py-14">
        <div className="col-span-2 max-w-xs space-y-4 lg:col-span-1">
          <Link href="/" aria-label={t("nav.homeLink")} className="inline-flex items-center gap-2.5">
            <span aria-hidden className="grid size-9 place-items-center rounded-md bg-white font-display text-[0.85rem] font-semibold tracking-tight text-brand-800 after:content-['AD']" />
            <span className="whitespace-nowrap font-display text-[1.375rem] leading-none tracking-tight text-white">Ana Dépôt</span>
          </Link>
          <p className="text-label font-normal leading-relaxed text-brand-100/90">{t("site.description")}</p>
        </div>
        <nav aria-label={t("footer.shop")}>
          <h2 className={heading}>{t("footer.shop")}</h2>
          <ul className="space-y-1">
            {nav.map((i) => <li key={i.href}><Link className={linkCls} href={i.href}>{i.label}</Link></li>)}
          </ul>
        </nav>
        <nav aria-label={t("footer.reservations")}>
          <h2 className={heading}>{t("footer.reservations")}</h2>
          <ul className="space-y-1">
            <li><Link className={linkCls} href="/reservations">{t("nav.trackReservation")}</Link></li>
            <li><Link className={linkCls} href="/cart">{t("footer.cart")}</Link></li>
            {/* Mirror the header: signed-in people get their account, guests get sign-in / create account. */}
            {signedIn ? (
              <li><Link className={linkCls} href="/account">{t("nav.account")}</Link></li>
            ) : (
              <>
                <li><Link className={linkCls} href="/auth/login">{t("nav.signIn")}</Link></li>
                <li><Link className={linkCls} href="/auth/sign-up">{t("footer.createAccount")}</Link></li>
              </>
            )}
          </ul>
          <h2 className={`${heading} mt-7`}>{t("footer.help")}</h2>
          <ul className="space-y-1">
            {Object.entries(infoPages).map(([slug, page]) => <li key={slug}><Link className={linkCls} href={`/info/${slug}`}>{t(page.key)}</Link></li>)}
          </ul>
        </nav>
        <div className="col-span-2 lg:col-span-1">
          <h2 className={heading}>{t("footer.contact")}</h2>
          {loc ? (
            <address className="text-label space-y-2.5 rounded-card border border-white/10 bg-white/5 p-4 font-normal not-italic text-brand-100">
              <p className="font-semibold text-white">{loc.storeName}</p>
              <p className="flex gap-2"><MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-200" />{loc.addressLine}, {loc.city}</p>
              {loc.phone && <p className="flex gap-2"><Phone aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-200" /><a href={`tel:${loc.phone.replace(/\s/g, "")}`} className="underline-offset-4 hover:text-white hover:underline">{loc.phone}</a></p>}
              <p className="flex gap-2"><Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-200" /><Link href="/info/pickup" className="underline underline-offset-4 hover:text-white">{t("footer.hours")}</Link></p>
            </address>
          ) : loading ? (
            <p className="text-label font-normal text-brand-100/70" role="status">{t("common.loading")}</p>
          ) : (
            <p className="text-label font-normal text-brand-100/90">{pickupError != null && !view ? t("home.pickup.unavailable") : view?.status === "disabled" ? t("home.pickup.reservationsPaused") : t("home.pickup.addressMissing")}</p>
          )}
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-page text-caption flex flex-col gap-3 py-5 text-brand-100/80 sm:flex-row sm:items-center sm:justify-between">
          <p className="inline-flex flex-wrap items-baseline gap-x-3">
            <span>© {siteConfig.name}</span>
            {/* Small and muted, beside the copyright. /admin is still checked on the server. */}
            <Link href="/admin" className="text-[0.7rem] font-normal text-brand-100/60 underline-offset-2 hover:text-brand-100/80 hover:underline">{t("footer.administration")}</Link>
          </p>
          <LanguageSelector />
        </div>
      </div>
    </footer>
  );
}
