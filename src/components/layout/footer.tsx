import { Check, Clock, MapPin, Phone } from "lucide-react";
import { infoPages, siteConfig } from "@/config/site";
import { LanguageSelector } from "@/i18n/language-selector";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { useSession } from "@/lib/auth/use-session";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { byPaymentTiming } from "@/lib/payments/methods";
import { useNavItems } from "./use-nav-items";
import { Wordmark } from "./wordmark";

const heading = "text-label border-b border-white/20 pb-2.5 font-semibold text-white";
const linkCls = "text-label inline-flex min-h-9 items-center font-normal text-brand-100 underline-offset-4 transition-colors hover:text-white hover:underline";

/**
 * Store footer on the deep brand colour: the counter's address first (it is where every order ends), then the ways around the store. Nothing is invented:
 * without a configured location it says the details are coming.
 */
export function Footer() {
  const t = useT();
  const nav = useNavItems();
  const { status } = useSession();
  const signedIn = status === "signed_in";
  const { deliveryOpen, methods } = usePaymentCapabilities();
  const payments = byPaymentTiming(methods ?? []);
  const { view, loading } = usePickupView();
  const loc = view?.status === "available" && view.location?.addressLine ? view.location : null;
  return (
    <footer className="on-deep mt-16 bg-brand-900 text-brand-100 sm:mt-24">
      <div className="container-page grid gap-6 border-b border-white/15 py-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-end lg:gap-16 lg:py-10">
        <div className="space-y-4">
          <Wordmark tone="light" size="lg" />
          <p className="text-label max-w-md font-normal text-brand-100">{t("site.description")}</p>
        </div>
        <div>
          <h2 className={heading}>{t("footer.contact")}</h2>
          {loc ? (
            <address className="text-label mt-3 grid gap-2.5 font-normal not-italic text-brand-100 sm:grid-cols-2">
              <p className="font-semibold text-white sm:col-span-2">{loc.storeName}</p>
              <p className="flex gap-2"><MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-200" />{loc.addressLine}, {loc.city}</p>
              {loc.phone && <p className="flex gap-2"><Phone aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-200" /><a href={`tel:${loc.phone.replace(/\s/g, "")}`} className="underline-offset-4 hover:text-white hover:underline">{loc.phone}</a></p>}
              <p className="flex gap-2"><Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-200" /><Link href="/info/pickup" className="underline underline-offset-4 hover:text-white">{t("footer.hours")}</Link></p>
            </address>
          ) : loading ? (
            <p className="text-label mt-3 font-normal text-brand-100" role="status">{t("common.loading")}</p>
          ) : (
            // No published pickup address: a way to reach the store, never a notice that something is off.
            <p className="text-label mt-3 font-normal"><Link href="/info/contact" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-white">{t("product.closedContact")}</Link></p>
          )}
        </div>
      </div>

      {/* How an order is paid and received: only what the server currently offers is named. */}
      <div className="container-page text-label grid gap-6 border-b border-white/15 py-8 font-normal md:grid-cols-2 lg:gap-16">
        <div data-testid="footer-payment">
          <h2 className={heading}>{t("footer.payment")}</h2>
          {payments.length ? (
            <ul className="mt-3 grid gap-1.5">
              {payments.map((group) => <li key={group.timing} className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-200" />{t(group.timing === "online" ? "footer.payOnline" : "footer.payLater")}</li>)}
            </ul>
          ) : (
            <p className="mt-3">{t("payNotice.generic")}</p>
          )}
        </div>
        <div>
          <h2 className={heading}>{t("footer.receiving")}</h2>
          <p className="mt-3">{t(deliveryOpen === true ? "footer.deliveryAndPickup" : "footer.pickupOnly")}</p>
        </div>
      </div>

      <div className="container-page grid grid-cols-2 gap-x-6 gap-y-8 py-10 md:grid-cols-3 lg:gap-x-16">
        <nav aria-label={t("footer.shop")}>
          <h2 className={heading}>{t("footer.shop")}</h2>
          <ul className="mt-2">
            {nav.map((i) => <li key={i.href}><Link className={linkCls} href={i.href}>{i.label}</Link></li>)}
          </ul>
        </nav>
        <nav aria-label={t("footer.reservations")}>
          <h2 className={heading}>{t("footer.reservations")}</h2>
          <ul className="mt-2">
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
        </nav>
        <nav aria-label={t("footer.help")} className="col-span-2 md:col-span-1">
          <h2 className={heading}>{t("footer.help")}</h2>
          <ul className="mt-2 grid grid-cols-2 gap-x-6 md:block">
            {/* Home delivery is only advertised while the store delivers; the page itself stays reachable. */}
            {Object.entries(infoPages).filter(([slug]) => slug !== "delivery" || deliveryOpen === true).map(([slug, page]) => <li key={slug}><Link className={linkCls} href={`/info/${slug}`}>{t(page.key)}</Link></li>)}
          </ul>
        </nav>
      </div>
      <div className="border-t border-white/15">
        <div className="container-page text-caption flex flex-col gap-3 py-5 text-brand-100 sm:flex-row sm:items-center sm:justify-between">
          <p className="inline-flex flex-wrap items-center gap-x-3">
            <span>© {siteConfig.name}</span>
            {/* Small and muted, beside the copyright. /admin is still checked on the server. */}
            <Link href="/admin" className="inline-flex min-h-9 items-center text-brand-200 underline-offset-4 hover:text-white hover:underline">{t("footer.administration")}</Link>
          </p>
          <LanguageSelector />
        </div>
      </div>
    </footer>
  );
}
