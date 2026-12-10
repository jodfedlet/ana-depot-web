import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { PriceTiersTable } from "@/components/ui/price-tiers";
import { Price } from "@/components/ui/price";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { ProductCard, ProductGrid } from "@/features/catalog/product-card";
import { useT } from "@/i18n/provider";
import { useCatalogPage } from "@/lib/api/catalog-hooks";
import type { CatalogQuery, Category, Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { snapshotFor } from "@/lib/catalog/pricing";
import { cn } from "@/lib/cn";
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import { discountPercent } from "@/lib/money";
import { hasVariants } from "@/lib/product";
import { hasOwnPicture } from "./category-grid";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/** A collection with fewer than three products gives the spare columns to its picture, so the row is always full. */
const COLLECTION_SPANS: Record<number, { art: string; list: string }> = {
  1: { art: "lg:col-span-3", list: "sm:grid-cols-3 lg:col-span-1 lg:grid-cols-1" },
  2: { art: "lg:col-span-2", list: "sm:grid-cols-3 lg:col-span-2 lg:grid-cols-2" },
  3: { art: "", list: "sm:grid-cols-3 lg:col-span-3" },
};

/** The latest published products, in the API's own `newest` order. */
export function NewArrivals({ products }: { products: Product[] }) {
  const t = useT();
  return (
    <section aria-labelledby="featured-title" className="container-page mt-16 sm:mt-24">
      <SectionHeading id="featured-title" title={t("home.featured")} description={t("home.featuredText")} link={{ label: t("home.viewAll"), href: "/products?sort=newest" }} />
      <ProductGrid products={products} />
    </section>
  );
}

/**
 * Reduced prices among the products already on this page. The API has no "on sale" filter and the catalog is never searched in the browser, so the
 * heading claims exactly that much; nothing is shown when none of them has a lower price in the chosen currency.
 */
export function Offers({ products }: { products: Product[] }) {
  const t = useT();
  const currency = useDisplayCurrency();
  const reduced = products
    .map((p) => inCurrency(p, currency))
    .filter((p): p is Product => p !== null && !hasVariants(p) && discountPercent(p.price, p.compareAtPrice) > 0)
    .slice(0, 3);
  if (!reduced.length) return null;
  return (
    <section aria-labelledby="offers-title" className="mt-16 bg-accent-50 py-12 sm:mt-24 sm:py-16">
      <Reveal className="container-page grid gap-8 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div>
          <p className="text-eyebrow text-accent-700">{t("home.offers.eyebrow")}</p>
          <h2 id="offers-title" className="text-h1 mt-2 text-accent-700">{t("home.offers.title")}</h2>
          <p className="text-body mt-3 max-w-md text-ink-soft">{t("home.offers.text")}</p>
        </div>
        <ul className="border-t-2 border-accent-600">
          {reduced.map((p) => (
            <li key={p.id} className="border-b border-accent-600/30">
              <Link href={`/products/${p.slug}`} className="group flex items-center gap-4 py-3 sm:gap-6 sm:py-4">
                <span className="relative block size-20 shrink-0 overflow-hidden rounded-card bg-surface sm:size-28">
                  <Image src={p.images[0].src} alt="" fill sizes="112px" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-display block text-lg leading-tight underline-offset-4 group-hover:underline sm:text-xl">{p.name}</span>
                  <Price price={p.price} compareAt={p.compareAtPrice} unit={p.unit} className="mt-1.5" />
                </span>
                <ArrowRight aria-hidden className="size-5 shrink-0 text-accent-700 transition-transform group-hover:translate-x-1" />
              </Link>
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}

/** The wholesale collection: the API's own `wholesale` filter, newest first (no "featured" flag exists, nothing is ranked in the browser). */
const WHOLESALE_QUERY: CatalogQuery = { wholesaleOnly: true, sort: "newest", pageSize: 4 };

/**
 * Buying in quantity: the explanation, one real price table and the products with quantity pricing, in ONE section. Hidden when there are none or when the call
 * fails. A product already shown in "latest products" is not listed a second time (its prices still serve as the example).
 */
export function Wholesale({ shown }: { shown: Product[] }) {
  const t = useT();
  const currency = useDisplayCurrency();
  const page = useCatalogPage(WHOLESALE_QUERY);
  const products = page.result?.products ?? [];
  if (!products.length) return null;
  const others = products.filter((p) => !shown.some((s) => s.id === p.id));
  const example = products.map((p) => inCurrency(p, currency)).find((p): p is Product => p !== null && p.hasWholesale && !hasVariants(p));
  return (
    <section aria-labelledby="wholesale-title" className="mt-16 sm:mt-24">
      <Reveal className="bg-ochre-100">
        <div className="container-page grid gap-8 py-10 sm:py-14 lg:grid-cols-2 lg:items-center lg:gap-16">
          <div>
            <p className="text-eyebrow text-ochre-800">{t("home.promo.eyebrow")}</p>
            <h2 id="wholesale-title" className="text-h1 mt-2 text-balance">{t("home.promo.title")}</h2>
            <p className="text-body mt-3 max-w-md">{t("home.promo.description")}</p>
            <ButtonLink href="/products?wholesale=1" size="lg" variant="ink" className="mt-6 w-full sm:w-auto">{t("home.promo.cta")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
          </div>
          {example && (
            // A real shelf label: this product's own quantity prices.
            <div className="rounded-card bg-surface p-4 shadow-raised sm:p-6">
              <PriceTiersTable snapshot={snapshotFor(example.pricing)} unit={example.unit} caption={example.name} />
            </div>
          )}
        </div>
      </Reveal>
      {others.length > 0 && (
        <Reveal className="container-page mt-8 sm:mt-10">
          <ProductGrid products={others} />
        </Reveal>
      )}
    </section>
  );
}

/** At most this many category blocks on the home page: more is a catalog page, not a home page. */
const MAX_COLLECTIONS = 3;

/**
 * One collection per category, each loaded from the API for that category (newest first). A product already shown in "latest products" is never repeated,
 * and a category with nothing new to show renders nothing. When the whole catalog already fits in the "latest" grid there is no block at all.
 */
export function Collections({ categories, shown, total }: { categories: Category[]; shown: Product[]; total: number }) {
  if (total <= shown.length) return null;
  const shownIds = new Set(shown.map((p) => p.id));
  return (
    <>
      {categories.slice(0, MAX_COLLECTIONS).map((category, i) => <Collection key={category.slug} category={category} flip={i % 2 === 1} shownIds={shownIds} />)}
    </>
  );
}

function Collection({ category, flip, shownIds }: { category: Category; flip: boolean; shownIds: Set<string> }) {
  const t = useT();
  const page = useCatalogPage({ category: category.slug, sort: "newest", pageSize: 3 + shownIds.size });
  const items = (page.result?.products ?? []).filter((p) => !shownIds.has(p.id)).slice(0, 3);
  if (!items.length) return null;
  const photo = hasOwnPicture(category);
  const spans = COLLECTION_SPANS[items.length];
  return (
    <section aria-labelledby={`cat-${category.slug}`} className="container-page mt-16 sm:mt-24">
      <Reveal>
        <SectionHeading id={`cat-${category.slug}`} title={category.name} description={category.description || undefined} link={{ label: t("home.viewAll"), href: `/products?category=${category.slug}` }} />
        {photo ? (
          <div className="grid gap-3 sm:gap-5 lg:grid-cols-4">
            {/* A picture of the collection; the "see all" link above is the control, so this duplicate is skipped by keyboard and screen readers. */}
            <Link href={`/products?category=${category.slug}`} tabIndex={-1} aria-hidden="true" className={cn("group relative block aspect-[16/9] overflow-hidden rounded-card bg-sand-100 lg:aspect-auto", spans.art, flip && "lg:order-2")}>
              <Image src={category.image.src} alt="" fill sizes={items.length < 3 ? "(min-width:1024px) 75vw, 100vw" : "(min-width:1024px) 25vw, 100vw"} className="object-cover transition-transform duration-700 group-hover:scale-105" />
            </Link>
            <ul className={cn("-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-1 sm:mx-0 sm:grid sm:gap-5 sm:overflow-visible sm:p-0", spans.list)}>
              {items.map((p) => <li key={p.id} className="flex w-[70%] shrink-0 snap-start flex-col sm:w-auto"><ProductCard product={p} /></li>)}
            </ul>
          </div>
        ) : <ProductGrid products={items} />}
      </Reveal>
    </section>
  );
}
