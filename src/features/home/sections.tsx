import { PackageSearch, Phone } from "lucide-react";
import { ApiErrorState } from "@/components/ui/api-error";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/states";
import { useLText, useT } from "@/i18n/provider";
import { useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { HOME_QUERY } from "@/lib/catalog-query";
import { CategoryGrid } from "./category-grid";
import { Collections, NewArrivals, Offers, Wholesale } from "./merchandising";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

export { CategoryGrid } from "./category-grid";
export { Hero } from "./hero";

/** Pickup facts from the API, set like the sign on the door. An incomplete address is said plainly. Default hours are labeled as a proposal. Nothing is invented. */
export function PickupSection() {
  const t = useT();
  const lt = useLText();
  const pickup = usePickupView();
  const { view } = pickup;
  const loc = view?.location;
  const hours = (loc?.schedule ?? []).filter((d) => d.open && d.from && d.to);
  const address = loc && loc.addressLine && loc.city ? `${loc.addressLine}, ${loc.city}` : "";
  return (
    <section aria-labelledby="pickup-home-title" className="container-page">
      <Reveal className="grid gap-x-12 gap-y-8 border-t-2 border-ink pt-8 md:grid-cols-2 lg:grid-cols-[5fr_4fr_3fr]">
        <div className="md:col-span-2 lg:col-span-1">
          <p className="text-eyebrow text-accent-700">{t("home.pickup.eyebrow")}</p>
          <h2 id="pickup-home-title" className="text-h1 mt-2">{t("home.pickup.title")}</h2>
          <p className="text-body mt-3 max-w-md text-ink-soft">{t("home.pickup.text")}</p>
          {view?.status === "disabled" && <p className="text-label mt-4 font-semibold text-warning-fg">{lt(view.message) || t("home.pickup.reservationsPaused")}</p>}
          <div className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <ButtonLink href="/reservations" size="lg" variant="primary"><PackageSearch aria-hidden className="size-5" />{t("nav.trackReservation")}</ButtonLink>
            <ButtonLink href="/info/how-it-works" size="lg" variant="outline">{t("announcement.link")}</ButtonLink>
          </div>
        </div>
        {loc ? (
          <>
            <address className="not-italic">
              {loc.storeName && <p className="text-label font-semibold text-ink-soft">{loc.storeName}</p>}
              <p className={address ? "font-display mt-1 text-2xl leading-snug text-balance sm:text-[1.75rem]" : "text-body mt-1 text-ink-soft"}>{address || t("home.pickup.addressMissing")}</p>
              {loc.phone && (
                <p className="mt-4">
                  <a href={`tel:${loc.phone.replace(/\s/g, "")}`} className="text-body inline-flex min-h-11 items-center gap-2 font-semibold text-brand-800 underline-offset-4 hover:underline"><Phone aria-hidden className="size-4" />{loc.phone}</a>
                </p>
              )}
            </address>
            {hours.length > 0 && (
              <div>
                <p className="text-label font-semibold">{t("home.pickup.hoursTitle")}</p>
                <ul className="text-label mt-2 divide-y divide-line font-normal">
                  {hours.map((d) => <li key={d.day} className="flex justify-between gap-4 py-1.5"><span className="text-ink-soft">{t(`pickup.days.${d.day}`)}</span><span className="text-price">{d.from}–{d.to}</span></li>)}
                </ul>
                {view?.openingHoursAreDefault && <p className="text-caption mt-2 text-ink-muted">{t("home.pickup.hoursDefault")}</p>}
              </div>
            )}
          </>
        ) : pickup.loading ? (
          <div className="md:col-span-2" role="status" aria-label={t("common.loading")}><Skeleton className="h-28 w-full" /></div>
        ) : pickup.error != null ? (
          <div role="status" className="flex flex-col justify-center gap-2 md:col-span-2">
            <p className="text-body text-ink-soft">{t("home.pickup.unavailable")}</p>
            <button type="button" onClick={pickup.reload} className="text-label min-h-11 self-start font-semibold text-brand-700 underline underline-offset-4">{t("dataState.retry")}</button>
          </div>
        ) : (
          <p className="text-body self-center text-ink-soft md:col-span-2">{view?.status === "disabled" ? t("home.pickup.reservationsPaused") : t("home.pickup.addressMissing")}</p>
        )}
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
  const pickup = <div className="mt-16 pb-4 sm:mt-24"><PickupSection /></div>;
  const loading = (cats.loading && !cats.categories.length) || (latest.loading && !latest.result);
  if (loading) return <div className="container-page mt-14" role="status" aria-label={t("common.loading")}><Skeleton className="h-9 w-64" /><div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-square" />)}</div></div>;
  if (cats.error != null && !cats.categories.length) return <div className="container-page mt-14"><ApiErrorState error={cats.error} onRetry={cats.reload} /></div>;
  const products = latest.result?.products ?? [];
  if (!cats.categories.length && !products.length) return <><CatalogInPreparation />{pickup}</>;
  return (
    <>
      {cats.categories.length > 1 && (
        <section id="categories" aria-labelledby="categories-title" className="container-page mt-14 scroll-mt-32 sm:mt-20">
          <SectionHeading id="categories-title" title={t("home.categories")} link={{ label: t("home.allProducts"), href: "/products" }} />
          <CategoryGrid categories={cats.categories} />
        </section>
      )}
      {products.length > 0 ? <NewArrivals products={products} />
        : latest.error != null ? <div className="container-page mt-16"><ApiErrorState error={latest.error} onRetry={latest.reload} /></div>
        : <CatalogInPreparation />}
      <Offers products={products} />
      <Collections categories={cats.categories} shown={products} total={latest.result?.total ?? products.length} />
      <Wholesale shown={products} />
      {pickup}
    </>
  );
}
