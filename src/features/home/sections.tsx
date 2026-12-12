import { Banknote, Store, Truck } from "lucide-react";
import { ApiErrorState } from "@/components/ui/api-error";
import { Link } from "@/components/navigation/link";
import { Skeleton } from "@/components/ui/states";
import { PaymentNotice } from "@/features/reservations/payment-notice";
import { useLocale, useT } from "@/i18n/provider";
import { useDeliveryInfo } from "@/lib/api/delivery-hooks";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { HOME_DISCOVERY_QUERY } from "@/lib/catalog-query";
import type { CatalogQuery } from "@/lib/catalog-types";
import { CategoryCollections, MoreToDiscover, NEW_ARRIVALS, NewArrivals, Offers, Popular, Wholesale } from "./merchandising";
import { CategoryNav, Departments } from "./storefront";

export { CategoryGrid } from "./category-grid";
export { Hero } from "./hero";

/**
 * The store, last and small: where to collect an order and where the store delivers, only while the server offers each, and how one pays (the methods the
 * server lists). Secondary
 * information for a shopper (the hours, zones and fees live on their own pages), never an announcement of what is switched off. Renders nothing when
 * neither way of receiving is offered and nothing is loading.
 */
export function ReceivingSection() {
  const t = useT();
  const locale = useLocale();
  const pickup = usePickupView();
  const { info } = useDeliveryInfo();
  const zones = info?.enabled ? info.zones.filter((z) => !z.paused) : [];
  const view = pickup.view;
  const loc = view?.status === "available" ? view.location : undefined;
  const address = loc && loc.addressLine && loc.city ? `${loc.addressLine}, ${loc.city}` : "";
  const fees = [...new Set(zones.flatMap((z) => z.rates.map((r) => formatMoney(r.fee, locale))))].slice(0, 3);
  if (!address && zones.length === 0) return null;
  const cell = "group flex min-h-24 items-start gap-4 px-1 py-5 sm:px-6";
  return (
    <section aria-labelledby="receiving-home-title" className="container-page">
      <h2 id="receiving-home-title" className="sr-only">{t("home.receiving.title")}</h2>
      <ul className={cn("grid border-y border-line-strong md:divide-x md:divide-line max-md:divide-y max-md:divide-line", address && zones.length > 0 ? "md:grid-cols-3" : "md:grid-cols-2")}>
        {address && (
          <li>
            <Link href="/info/pickup" className={cell}>
              <Store aria-hidden className="mt-0.5 size-6 shrink-0 text-brand-700" />
              <span className="min-w-0">
                <span className="text-kicker block text-ink-muted">{t("home.pickup.eyebrow")}</span>
                <span className="font-display mt-1 block text-lg leading-snug text-balance">{loc?.storeName ? `${loc.storeName} · ` : ""}{address}</span>
                <span className="text-label mt-1 block font-semibold text-brand-700 underline-offset-4 group-hover:underline">{t("footer.hours")}</span>
              </span>
            </Link>
          </li>
        )}
        {zones.length > 0 && (
          <li>
            <Link href="/info/delivery" className={cell}>
              <Truck aria-hidden className="mt-0.5 size-6 shrink-0 text-brand-700" />
              <span className="min-w-0">
                <span className="text-kicker block text-ink-muted">{t("home.delivery.title")}</span>
                <span className="font-display mt-1 block text-lg leading-snug">{zones.slice(0, 3).map((z) => z.name).join(" · ")}</span>
                <span className="text-label mt-1 block font-semibold text-brand-700 underline-offset-4 group-hover:underline">{fees.length ? `${fees.join(" · ")} — ` : ""}{t("home.delivery.all")}</span>
              </span>
            </Link>
          </li>
        )}
        <li>
          <Link href="/info/how-it-works" className={cell}>
            <Banknote aria-hidden className="mt-0.5 size-6 shrink-0 text-brand-700" />
            <span className="min-w-0">
              <span className="text-kicker block text-ink-muted">{t("footer.payment")}</span>
              <span className="text-label mt-1 block font-normal text-ink-soft"><PaymentNotice /></span>
            </span>
          </Link>
        </li>
      </ul>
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

/** The most ordered products (API `popular`) and the products with quantity pricing (API `wholesale`), newest first. */
const POPULAR_QUERY: CatalogQuery = { sort: "popular", pageSize: 12 };
const WHOLESALE_QUERY: CatalogQuery = { wholesaleOnly: true, sort: "newest", pageSize: 4 };

/**
 * The home page's shelves, in a shopper's order: categories, new arrivals, best sellers, offers, category collections, more products, wholesale, then the
 * store's practical facts. Every shelf comes from the API (one newest page shared with the hero, the popular order, the wholesale filter, one page per
 * collection) and each hides itself when the catalog cannot fill it; nothing is ranked, invented or searched in the browser.
 */
export function HomeCatalogSections() {
  const t = useT();
  const cats = useCategories();
  const discovery = useCatalogPage(HOME_DISCOVERY_QUERY);
  const popular = useCatalogPage(POPULAR_QUERY);
  const wholesale = useCatalogPage(WHOLESALE_QUERY);
  // fulfilment and service facts come last and small: the home page is for products
  const receiving = <div className="mt-16 pb-6 sm:mt-24"><ReceivingSection /></div>;
  const loading = (cats.loading && !cats.categories.length) || (discovery.loading && !discovery.result);
  if (loading) return <div className="container-page mt-12" role="status" aria-label={t("common.loading")}><Skeleton className="h-9 w-64" /><div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className={i >= 4 ? "aspect-square max-md:hidden" : "aspect-square"} />)}</div></div>;
  if (cats.error != null && !cats.categories.length) return <div className="container-page mt-14"><ApiErrorState error={cats.error} onRetry={cats.reload} /></div>;
  const products = discovery.result?.products ?? [];
  const total = discovery.result?.total ?? products.length;
  if (!cats.categories.length && !products.length) return <><CatalogInPreparation /><Departments />{receiving}</>;
  const latest = products.slice(0, NEW_ARRIVALS);
  const shownIds = new Set(latest.map((p) => p.id));
  const popularProducts = popular.result?.products ?? [];
  const wholesaleProducts = wholesale.result?.products ?? [];
  return (
    <>
      <CategoryNav categories={cats.categories} products={products} total={total} />
      {latest.length > 0 ? <NewArrivals products={latest} total={total} categories={cats.categories} />
        : discovery.error != null ? <div className="container-page mt-16"><ApiErrorState error={discovery.error} onRetry={discovery.reload} /></div>
        : <CatalogInPreparation />}
      <Popular products={popularProducts} shownIds={shownIds} />
      <Offers candidates={[...products, ...popularProducts, ...wholesaleProducts]} total={total} categories={cats.categories} />
      <CategoryCollections categories={cats.categories} shownIds={shownIds} total={total} />
      <MoreToDiscover products={products.slice(NEW_ARRIVALS)} />
      <Wholesale products={wholesaleProducts} />
      {receiving}
    </>
  );
}
