import { Banknote, PackageSearch, Phone, Store, Truck } from "lucide-react";
import { ApiErrorState } from "@/components/ui/api-error";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/states";
import { PaymentNotice } from "@/features/reservations/payment-notice";
import { useLText, useLocale, useT } from "@/i18n/provider";
import { useDeliveryInfo } from "@/lib/api/delivery-hooks";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { HOME_QUERY } from "@/lib/catalog-query";
import { CategoryGrid } from "./category-grid";
import { EditorialPhoto } from "./editorial-photo";
import { HowShopping } from "./how-shopping";
import { Collections, NewArrivals, Offers, Popular, Wholesale } from "./merchandising";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

export { CategoryGrid } from "./category-grid";
export { Hero } from "./hero";

/**
 * How an order reaches the customer, from the API: delivery zones and their fees when the store delivers, then the shop where orders are collected, then how to pay.
 * An incomplete address is said plainly, default hours are labelled as a proposal, and nothing is invented.
 */
export function ReceivingSection() {
  const t = useT();
  const lt = useLText();
  const locale = useLocale();
  const pickup = usePickupView();
  const { info } = useDeliveryInfo();
  const zones = info?.enabled ? info.zones.filter((z) => !z.paused) : [];
  const { view } = pickup;
  const loc = view?.location;
  const hours = (loc?.schedule ?? []).filter((d) => d.open && d.from && d.to);
  const address = loc && loc.addressLine && loc.city ? `${loc.addressLine}, ${loc.city}` : "";
  return (
    <section aria-labelledby="receiving-home-title" className="container-page">
      <Reveal>
        <SectionHeading id="receiving-home-title" kicker={t("home.receiving.kicker")} title={t(info?.enabled ? "home.receiving.title" : "home.pickup.title")} />
        <div className={cn("grid gap-6 lg:gap-8", info?.enabled && "lg:grid-cols-2")}>
          {info?.enabled && (
            <div data-testid="home-delivery" className="flex flex-col rounded-card bg-brand-50 p-6 sm:p-9">
              <h3 className="text-h2 flex items-center gap-3"><Truck aria-hidden className="size-6 text-brand-700" />{t("home.delivery.title")}</h3>
              <p className="text-body mt-3 max-w-md text-ink-soft">{t("home.delivery.text")}</p>
              {zones.length > 0 && (
                <ul className="text-label mt-6 divide-y divide-brand-200 border-y border-brand-200 font-normal">
                  {zones.slice(0, 4).map((z) => (
                    <li key={z.name} className="flex flex-wrap justify-between gap-x-4 py-3">
                      <span className="font-semibold">{z.name}</span>
                      <span className="text-price">{z.rates.map((r) => formatMoney(r.fee, locale)).join(" · ")}</span>
                    </li>
                  ))}
                </ul>
              )}
              <ButtonLink href="/info/delivery" variant="outline" className="mt-6 self-start">{t("home.delivery.all")}</ButtonLink>
            </div>
          )}
          <div className={cn("grid overflow-hidden rounded-card bg-sand-50", !info?.enabled && "lg:grid-cols-2")}>
            <div aria-hidden className={cn("relative aspect-[16/9]", !info?.enabled && "lg:aspect-auto lg:min-h-96")}><EditorialPhoto name="counter" sizes="(min-width:1024px) 50vw, 100vw" /></div>
            <div className="p-6 sm:p-9">
              <h3 className="text-h2 flex items-center gap-3"><Store aria-hidden className="size-6 text-brand-700" />{t("home.pickup.eyebrow")}</h3>
              <p className="text-body mt-3 max-w-md text-ink-soft">{t("home.pickup.text")}</p>
              {view?.status === "disabled" && <p className="text-label mt-3 font-semibold text-warning-fg">{lt(view.message) || t("home.pickup.paused")}</p>}
              {loc ? (
                <div className="mt-5 grid gap-6 sm:grid-cols-2">
                  <address className="not-italic">
                    {loc.storeName && <p className="text-label font-semibold text-ink-soft">{loc.storeName}</p>}
                    <p className={address ? "font-display mt-1 text-xl leading-snug text-balance" : "text-body mt-1 text-ink-soft"}>{address || t("home.pickup.addressMissing")}</p>
                    {loc.phone && (
                      <p className="mt-2">
                        <a href={`tel:${loc.phone.replace(/\s/g, "")}`} className="text-body inline-flex min-h-11 items-center gap-2 font-semibold text-brand-800 underline-offset-4 hover:underline"><Phone aria-hidden className="size-4" />{loc.phone}</a>
                      </p>
                    )}
                  </address>
                  {hours.length > 0 && (
                    <div>
                      <p className="text-label font-semibold">{t("home.pickup.hoursTitle")}</p>
                      <ul className="text-label mt-2 divide-y divide-line-strong/60 font-normal">
                        {hours.map((d) => <li key={d.day} className="flex justify-between gap-4 py-1.5"><span className="text-ink-soft">{t(`pickup.days.${d.day}`)}</span><span className="text-price">{d.from}–{d.to}</span></li>)}
                      </ul>
                      {view?.openingHoursAreDefault && <p className="text-caption mt-2 text-ink-muted">{t("home.pickup.hoursDefault")}</p>}
                    </div>
                  )}
                </div>
              ) : pickup.loading ? (
                <div className="mt-5" role="status" aria-label={t("common.loading")}><Skeleton className="h-28 w-full" /></div>
              ) : pickup.error != null ? (
                <div role="status" className="mt-5 flex flex-col gap-2">
                  <p className="text-body text-ink-soft">{t("home.pickup.unavailable")}</p>
                  <button type="button" onClick={pickup.reload} className="text-label min-h-11 self-start font-semibold text-brand-700 underline underline-offset-4">{t("dataState.retry")}</button>
                </div>
              ) : (
                <p className="text-body mt-5 text-ink-soft">{view?.status === "disabled" ? t("home.pickup.paused") : t("home.pickup.addressMissing")}</p>
              )}
            </div>
          </div>
        </div>
        <div className="mt-8 flex flex-col gap-4 border-t border-line pt-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="text-label flex gap-2.5 font-normal text-ink-soft"><Banknote aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-700" /><PaymentNotice /></div>
          <ButtonLink href="/reservations" variant="primary" className="shrink-0"><PackageSearch aria-hidden className="size-5" />{t("nav.trackReservation")}</ButtonLink>
        </div>
      </Reveal>
    </section>
  );
}

/** Said when the catalog has nothing to show yet, with a picture instead of an empty box. */
function CatalogInPreparation() {
  const t = useT();
  return (
    <div className="container-page mt-14 sm:mt-20">
      <div className="grid overflow-hidden rounded-card bg-sand-50 md:grid-cols-[2fr_3fr]">
        <div aria-hidden className="relative aspect-[16/10] bg-brand-100 md:aspect-auto md:min-h-72">
          <span className="absolute bottom-0 left-1/2 h-[70%] w-[38%] -translate-x-1/2 rounded-t-full bg-brand-700" />
        </div>
        <div className="flex flex-col justify-center p-7 sm:p-12">
          <h2 className="text-h1">{t("home.emptyTitle")}</h2>
          <p className="text-body mt-3 max-w-md text-ink-soft">{t("home.emptyText")}</p>
        </div>
      </div>
    </div>
  );
}

/** Home merchandising from the API: the categories, the latest published products (no "featured" flag exists), reductions, collections and quantity pricing. */
export function HomeCatalogSections() {
  const t = useT();
  const cats = useCategories();
  const latest = useCatalogPage(HOME_QUERY);
  const receiving = <div className="mt-20 pb-6 sm:mt-28"><ReceivingSection /></div>;
  const loading = (cats.loading && !cats.categories.length) || (latest.loading && !latest.result);
  if (loading) return <div className="container-page mt-14" role="status" aria-label={t("common.loading")}><Skeleton className="h-9 w-64" /><div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-square" />)}</div></div>;
  if (cats.error != null && !cats.categories.length) return <div className="container-page mt-14"><ApiErrorState error={cats.error} onRetry={cats.reload} /></div>;
  const products = latest.result?.products ?? [];
  if (!cats.categories.length && !products.length) return <><CatalogInPreparation /><HowShopping />{receiving}</>;
  return (
    <>
      {cats.categories.length > 1 && (
        <section id="categories" aria-labelledby="categories-title" className="container-page mt-14 scroll-mt-32 sm:mt-24">
          <SectionHeading id="categories-title" title={t("home.categories")} description={t("home.categoriesText")} link={{ label: t("home.allProducts"), href: "/products" }} />
          <CategoryGrid categories={cats.categories} />
        </section>
      )}
      {products.length > 0 ? <NewArrivals products={products} />
        : latest.error != null ? <div className="container-page mt-16"><ApiErrorState error={latest.error} onRetry={latest.reload} /></div>
        : <CatalogInPreparation />}
      <Popular shown={products} />
      <Offers products={products} />
      <HowShopping />
      <Collections categories={cats.categories} shown={products} total={latest.result?.total ?? products.length} />
      <Wholesale shown={products} />
      {receiving}
    </>
  );
}
