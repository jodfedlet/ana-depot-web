import { ArrowDown, ArrowRight, Truck, UserRound, Wallet } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { MoneyText } from "@/components/ui/price";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { OrderingClosedNotice } from "@/features/reservations/ordering";
import { useT } from "@/i18n/provider";
import { useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { HOME_QUERY } from "@/lib/catalog-query";
import type { Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import { byPaymentTiming } from "@/lib/payments/methods";
import { displayPrice } from "@/lib/product";
import { EditorialPhoto } from "./editorial-photo";

/** What the store does, where to start, and how paying and receiving work. It names no category and no trade: the store sells general merchandise. */
export function Hero() {
  const t = useT();
  const currency = useDisplayCurrency();
  const latest = useCatalogPage(HOME_QUERY);
  const { categories } = useCategories();
  const { deliveryOpen, methods } = usePaymentCapabilities();
  const delivers = deliveryOpen === true; // delivery is announced only while the store says it delivers
  const timings = byPaymentTiming(methods ?? []).map((g) => g.timing);
  const featured = (latest.result?.products ?? []).map((p) => inCurrency(p, currency)).find((p): p is Product => p !== null && p.images[0].src !== PLACEHOLDER_IMAGE);
  // Each sentence of the headline gets its own line. The text itself is the dictionary's, unchanged.
  const [first, ...rest] = t(delivers ? "home.hero.titleDelivery" : "home.hero.title").split(". ");
  const facts = [
    timings.length ? { icon: Wallet, text: t(timings.length > 1 ? "home.points.payBoth" : timings[0] === "online" ? "home.points.payOnline" : "home.points.payLater") } : null,
    { icon: Truck, text: t(delivers ? "home.points.delivery" : "home.points.pickup") },
    { icon: UserRound, text: t("home.points.noAccount") },
  ].filter((f) => f !== null);

  return (
    <>
      <section aria-labelledby="hero-title" className="overflow-hidden bg-sand-50">
        <div className="container-page grid items-center gap-8 py-8 sm:py-12 lg:grid-cols-[minmax(0,10fr)_minmax(0,11fr)] lg:gap-16 lg:py-16">
          <div className="min-w-0">
            <p className="enter text-kicker text-accent-700">{t("home.hero.eyebrow")}</p>
            <h1 id="hero-title" className="enter text-display mt-4 text-balance [animation-delay:60ms]">
              {rest.length ? <><span className="inline-block">{first}.</span> <em className="inline-block font-normal text-brand-700">{rest.join(". ")}</em></> : first}
            </h1>
            <p className="enter text-body mt-5 max-w-lg text-pretty text-ink-soft [animation-delay:120ms] lg:text-lg">{t(delivers ? "home.hero.descriptionDelivery" : "home.hero.description")}</p>
            <div className="enter mt-7 flex flex-col gap-2 [animation-delay:180ms] sm:flex-row sm:items-center sm:gap-7">
              <ButtonLink href="/products" size="lg" className="sm:px-9">{t("home.hero.primary")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
              {categories.length > 1 && (
                <a href="#categories" className="text-label inline-flex min-h-11 items-center justify-center gap-1.5 font-semibold underline decoration-line-strong decoration-2 underline-offset-8 hover:decoration-ink">
                  {t("home.hero.secondary")}<ArrowDown aria-hidden className="size-4" />
                </a>
              )}
            </div>
            <ul aria-label={t("home.points.label")} className="enter text-label mt-9 grid gap-3 border-t border-line-strong pt-5 font-medium [animation-delay:240ms] sm:grid-cols-3">
              {facts.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-2.5"><Icon aria-hidden className="mt-px size-4.5 shrink-0 text-brand-700" />{text}</li>
              ))}
            </ul>
          </div>

          {/* One tall picture, two stacked beside it: three different shelves, so no single trade is claimed. */}
          <div className="enter relative min-w-0 [animation-delay:200ms]">
            <div aria-hidden className="grid h-56 grid-cols-[6fr_5fr] grid-rows-2 gap-2 sm:h-80 sm:gap-3 lg:h-[34rem]">
              <div className="relative row-span-2 overflow-hidden rounded-tl-[9rem] rounded-tr-card rounded-b-card bg-sand-100"><EditorialPhoto name="shelf" eager sizes="(min-width:1024px) 28vw, 55vw" /></div>
              <div className="relative overflow-hidden rounded-card bg-sand-100"><EditorialPhoto name="textiles" sizes="(min-width:1024px) 22vw, 45vw" /></div>
              <div className="relative overflow-hidden rounded-card bg-sand-100"><EditorialPhoto name="workshop" sizes="(min-width:1024px) 22vw, 45vw" /></div>
            </div>
            {featured && (
              // A real product of the store, with the price the API states
              <Link href={`/products/${featured.slug}`} className="group absolute -bottom-3 right-2 flex max-w-[17rem] items-center gap-3 rounded-card bg-surface p-2.5 pr-4 shadow-float sm:right-auto sm:-left-4 lg:bottom-8 lg:-left-8">
                <span className="relative block size-14 shrink-0 overflow-hidden rounded-control bg-sand-50"><Image src={featured.images[0].src} alt="" fill sizes="56px" className="object-cover" /></span>
                <span className="min-w-0">
                  <span className="text-kicker block text-ink-muted">{t("nav.newArrivals")}</span>
                  <span className="text-label block truncate underline-offset-2 group-hover:underline">{featured.name}</span>
                  <MoneyText value={displayPrice(featured).price} className="text-label text-price" />
                </span>
              </Link>
            )}
          </div>
        </div>
      </section>
      <div className="container-page"><OrderingClosedNotice className="mt-8" /></div>
    </>
  );
}
