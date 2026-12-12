import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { PriceTiersTable } from "@/components/ui/price-tiers";
import { hasPhoto } from "@/components/ui/product-image";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { ProductCard, ProductGrid, shelfColumns, shelfGap } from "@/features/catalog/product-card";
import { useT } from "@/i18n/provider";
import { useCatalogPage } from "@/lib/api/catalog-hooks";
import { homeCategoryQuery } from "@/lib/catalog-query";
import type { Category, Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { snapshotFor } from "@/lib/catalog/pricing";
import { cn } from "@/lib/cn";
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import { discountPercent } from "@/lib/money";
import { hasVariants } from "@/lib/product";
import { hasOwnPicture } from "./category-grid";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/** How many products the new-arrivals shelf shows: two full rows of four on a desktop. */
export const NEW_ARRIVALS = 8;

/** On phones the heading's "see everything" button moves under the shelf, full width, where the thumb is. */
function PhoneViewAll({ href, label }: { href: string; label: string }) {
  return <ButtonLink href={href} variant="outline" full className="mt-8 sm:hidden">{label}<ArrowRight aria-hidden className="size-4" /></ButtonLink>;
}

/**
 * The way to the whole catalog, as a deep-teal panel: what completes a shelf of one to three products so the row is composed rather than half empty. It states
 * only real facts (the catalog's product count and its categories, from the API). Container queries let the same panel work in one column or across three.
 */
function CatalogPanel({ total, categories }: { total: number; categories: Category[] }) {
  const t = useT();
  return (
    <div className="on-deep @container flex size-full flex-col justify-between gap-6 rounded-card bg-brand-900 p-4 text-white @xs:p-6 @lg:p-8">
      <div>
        <p className="text-kicker text-ochre-300">{t("home.browse.kicker")}</p>
        <p className="font-display mt-2 text-xl leading-tight text-balance @xs:text-2xl @lg:text-[2rem]">{t("home.browse.title")}</p>
        <p className="text-label mt-2 text-brand-100">{t("catalog.count", { count: total })}</p>
      </div>
      {categories.length > 0 && (
        <ul className="hidden flex-wrap gap-2 @sm:flex" aria-label={t("home.categories")}>
          {categories.slice(0, 8).map((c) => (
            <li key={c.slug}>
              <Link href={`/products?category=${c.slug}`} className="text-label inline-flex min-h-11 items-center rounded-control px-3.5 font-semibold text-white ring-1 ring-inset ring-white/30 transition-colors hover:bg-white/10">{c.name}</Link>
            </li>
          ))}
        </ul>
      )}
      <ButtonLink href="/products" variant="inverse" full className="@max-xs:px-3 @max-xs:text-[0.8125rem] @sm:w-auto @sm:self-start">{t("home.viewAllProducts")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
    </div>
  );
}

/** Where the panel sits after one, two or three cards: it takes the rest of the row at every width (2 columns, 3 from `md`, 4 from `lg`). */
const PANEL_SPAN: Record<number, string> = {
  1: "col-span-1 md:col-span-2 lg:col-span-3",
  2: "col-span-2 md:col-span-1 lg:col-span-2",
  3: "col-span-2 md:col-span-3 lg:col-span-1",
};

/** A short shelf (one to three products): full-size cards, then the catalog panel filling the row. */
function Spotlight({ products, total, categories, priorityCount = 0 }: { products: Product[]; total: number; categories: Category[]; priorityCount?: number }) {
  return (
    <ul className={cn("grid", shelfGap, shelfColumns.wide)}>
      {products.map((p, i) => <li key={p.id} className="flex flex-col"><ProductCard product={p} priority={i < priorityCount} /></li>)}
      <li className={cn("flex", PANEL_SPAN[products.length])}><CatalogPanel total={total} categories={categories} /></li>
    </ul>
  );
}

/**
 * New arrivals: the API's own `newest` order, up to eight products in rows of four (two on phones, three on tablets; a row is never left half full). One to
 * three products get the spotlight composition instead of a lone card at the start of an empty row.
 */
export function NewArrivals({ products, total, categories }: { products: Product[]; total: number; categories: Category[] }) {
  const t = useT();
  const items = products.slice(0, NEW_ARRIVALS);
  const short = items.length <= 3;
  return (
    <section aria-labelledby="featured-title" className="container-page mt-12 sm:mt-16">
      <SectionHeading id="featured-title" kicker={t("nav.newArrivals")} title={t("home.featured")} description={t("home.featuredText")}
        link={short ? undefined : { label: t("home.viewAllProducts"), href: "/products" }} />
      {short
        ? <Spotlight products={items} total={total} categories={categories} priorityCount={3} />
        : <ProductGrid products={items} priorityCount={4} trim />}
      {!short && <PhoneViewAll href="/products" label={t("home.viewAllProducts")} />}
    </section>
  );
}

/**
 * Best sellers: the API's `popular` order (only products ordered in the last 90 days, in orders that stood, most units first), so the rank shown is the API's.
 * A shelf needs four products (a "most ordered" shelf of one or two claims little), and it is skipped when every one of them is already in the new arrivals.
 */
export function Popular({ products, shownIds }: { products: Product[]; shownIds: Set<string> }) {
  const t = useT();
  const items = products.slice(0, 4);
  if (items.length < 4 || items.every((p) => shownIds.has(p.id))) return null;
  return (
    <section aria-labelledby="popular-title" className="container-page mt-16 sm:mt-24">
      <Reveal>
        <SectionHeading id="popular-title" kicker={t("home.popular.kicker")} title={t("home.popular.title")} description={t("home.popular.text")} link={{ label: t("home.viewAll"), href: "/products?sort=popular" }} />
        <ol className={cn("grid", shelfGap, shelfColumns.wide)}>
          {items.map((p, i) => (
            <li key={p.id} className={cn("flex flex-col", i === 3 && "md:max-lg:hidden")}>
              <span aria-hidden className="font-display mb-2 block text-[1.75rem] leading-none text-brand-700">{i + 1}</span>
              <ProductCard product={p} />
            </li>
          ))}
        </ol>
        <PhoneViewAll href="/products?sort=popular" label={t("home.viewAll")} />
      </Reveal>
    </section>
  );
}

/**
 * Reduced prices among the products this page has already received from the API (newest, most ordered, wholesale). The API has no "on sale" filter and the
 * catalog is never searched in the browser, so the heading says "a selection" and there is no "see all offers". A product is reduced when it has a lower price
 * in the chosen currency (variant products are skipped: a variant's own price ignores the product sale price). Hidden when there is none.
 */
export function Offers({ candidates, total, categories }: { candidates: Product[]; total: number; categories: Category[] }) {
  const t = useT();
  const currency = useDisplayCurrency();
  const seen = new Set<string>();
  const reduced = candidates.filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    const view = inCurrency(p, currency);
    return view !== null && !hasVariants(view) && discountPercent(view.price, view.compareAtPrice) > 0;
  }).slice(0, 4);
  if (!reduced.length) return null;
  return (
    <section aria-labelledby="offers-title" className="mt-16 bg-accent-50 py-10 sm:mt-24 sm:py-14">
      <Reveal className="container-page">
        <SectionHeading id="offers-title" kicker={t("home.offers.eyebrow")} title={t("home.offers.title")} description={t("home.offers.text")} />
        {reduced.length <= 3
          ? <Spotlight products={reduced} total={total} categories={categories} />
          : <ProductGrid products={reduced} trim />}
      </Reveal>
    </section>
  );
}

/** At most this many category collections on the home page: more is the catalog. */
const MAX_COLLECTIONS = 3;

/**
 * Category collections: the largest categories (by the API's product count), each with four of its newest products and a way into it. Only when the catalog
 * is larger than the new arrivals (otherwise every product is already above). Products not shown above come first; one already shown may complete the four.
 */
export function CategoryCollections({ categories, shownIds, total }: { categories: Category[]; shownIds: Set<string>; total: number }) {
  if (total <= NEW_ARRIVALS) return null;
  const chosen = categories.filter((c) => (c.productCount ?? 0) >= 4).sort((a, b) => (b.productCount ?? 0) - (a.productCount ?? 0)).slice(0, MAX_COLLECTIONS);
  return <>{chosen.map((c) => <Collection key={c.slug} category={c} shownIds={shownIds} />)}</>;
}

function Collection({ category, shownIds }: { category: Category; shownIds: Set<string> }) {
  const t = useT();
  const page = useCatalogPage(homeCategoryQuery(category.slug));
  const products = page.result?.products ?? [];
  const items = [...products.filter((p) => !shownIds.has(p.id)), ...products.filter((p) => shownIds.has(p.id))].slice(0, 4);
  if (items.length < 4) return null;
  const src = hasOwnPicture(category) ? category.image.src : products.map((p) => p.images[0]).find(hasPhoto)?.src;
  const id = `cat-${category.slug}`;
  const href = `/products?category=${category.slug}`;
  const count = category.productCount !== undefined ? t("catalog.count", { count: category.productCount }) : null;
  return (
    <section aria-labelledby={id} className="container-page mt-16 sm:mt-24">
      <Reveal className="grid gap-6 lg:grid-cols-5 lg:gap-5">
        {/* The category's sign: a row above the products on phones and tablets, a tall photograph beside them on a desktop. */}
        <Link href={href} className={cn("group relative flex items-center gap-4 overflow-hidden rounded-card lg:flex-col lg:items-start lg:justify-end lg:p-6", src ? "lg:text-white" : "lg:bg-brand-800 lg:text-white")}>
          {src && (
            <>
              <span className="relative block size-16 shrink-0 overflow-hidden rounded-full bg-sand-100 sm:size-20 lg:hidden"><Image src={src} alt="" fill sizes="80px" className="object-cover" /></span>
              <Image src={src} alt="" fill sizes="20vw" className="hidden object-cover transition-transform duration-700 group-hover:scale-[1.04] lg:block" />
              <span aria-hidden className="absolute inset-0 hidden bg-linear-to-t from-brand-900/85 via-brand-900/30 to-transparent lg:block" />
            </>
          )}
          <span className="relative min-w-0 flex-1 lg:flex-none">
            <h2 id={id} className="text-h2 sm:text-[2.25rem] lg:text-[1.75rem] lg:leading-tight">{category.name}</h2>
            {count && <span className="text-label mt-1 block text-ink-soft lg:text-brand-100">{count}</span>}
          </span>
          <span className="text-label relative inline-flex min-h-11 shrink-0 items-center gap-1.5 font-semibold underline decoration-2 underline-offset-8 lg:mt-3">
            <span className="max-sm:sr-only">{t("home.collection.cta")}</span><ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-1" />
          </span>
        </Link>
        <div className="lg:col-span-4"><ProductGrid products={items} trim /></div>
      </Reveal>
    </section>
  );
}

/** More to discover: the next newest products after the new arrivals (the same API page), when there are at least four of them. */
export function MoreToDiscover({ products }: { products: Product[] }) {
  const t = useT();
  const items = products.slice(0, 8);
  if (items.length < 4) return null;
  return (
    <section aria-labelledby="more-title" className="container-page mt-16 sm:mt-24">
      <Reveal>
        <SectionHeading id="more-title" title={t("home.more.title")} description={t("home.more.text")} link={{ label: t("home.viewAllProducts"), href: "/products" }} />
        <ProductGrid products={items} trim />
        <PhoneViewAll href="/products" label={t("home.viewAllProducts")} />
      </Reveal>
    </section>
  );
}

/**
 * Buying in quantity: what it means, one real price table (a product's own tiers, in the chosen currency) and up to three products with quantity pricing,
 * from the API's `wholesale` filter. Hidden when there are none. With fewer than two products the panel stands alone (the table already names one).
 */
export function Wholesale({ products }: { products: Product[] }) {
  const t = useT();
  const currency = useDisplayCurrency();
  if (!products.length) return null;
  const shown = products.length >= 3 ? products.slice(0, 3) : products.length === 2 ? products : [];
  const example = products.map((p) => inCurrency(p, currency)).find((p): p is Product => p !== null && p.hasWholesale && !hasVariants(p));
  const panel: ReactNode = (
    <div className={cn("on-deep @container rounded-panel bg-brand-900 p-6 text-white sm:p-8 lg:p-10", shown.length === 3 ? "xl:col-span-2" : shown.length === 2 ? "xl:col-span-3" : "xl:col-span-5")}>
      <div className="grid gap-8 @3xl:grid-cols-2 @3xl:items-center">
        <div>
          <p className="text-kicker text-ochre-300">{t("home.promo.eyebrow")}</p>
          <h2 id="wholesale-title" className="text-h2 mt-2 text-balance text-white sm:text-[2.25rem]">{t("home.promo.title")}</h2>
          <p className="text-body mt-3 max-w-md text-brand-100">{t("home.promo.description")}</p>
          <p className="text-label mt-2 max-w-md text-brand-100">{t("home.promo.rules")}</p>
          <ButtonLink href="/products?wholesale=1" size="lg" variant="inverse" className="mt-6 w-full sm:w-auto">{t("home.promo.cta")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
        </div>
        {example && (
          // A real shelf label: this product's own quantity prices.
          <div className="rounded-card bg-surface p-4 text-ink">
            <PriceTiersTable snapshot={snapshotFor(example.pricing)} unit={example.unit} caption={example.name} />
          </div>
        )}
      </div>
    </div>
  );
  return (
    <section aria-labelledby="wholesale-title" className="container-page mt-16 sm:mt-24">
      <Reveal className="grid gap-x-5 gap-y-8 xl:grid-cols-5">
        {panel}
        {shown.length > 0 && (
          <ul className={cn("grid grid-cols-2 self-start", shelfGap, shown.length === 3 ? "md:grid-cols-3 xl:col-span-3" : "xl:col-span-2")}>
            {shown.map((p, i) => <li key={p.id} className={cn("flex flex-col", i === 2 && "max-md:hidden")}><ProductCard product={p} /></li>)}
          </ul>
        )}
      </Reveal>
    </section>
  );
}
