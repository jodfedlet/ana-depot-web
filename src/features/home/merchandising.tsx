import { cn } from "@/lib/cn";
import { ProductImage, hasPhoto } from "@/components/ui/product-image";
import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { PriceTiersTable } from "@/components/ui/price-tiers";
import { Price } from "@/components/ui/price";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { ProductGrid } from "@/features/catalog/product-card";
import { useT } from "@/i18n/provider";
import { useCatalogPage } from "@/lib/api/catalog-hooks";
import type { CatalogQuery, Category, Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { snapshotFor } from "@/lib/catalog/pricing";
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import { discountPercent } from "@/lib/money";
import { hasVariants } from "@/lib/product";
import { EditorialPhoto } from "./editorial-photo";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * The latest published products, in the API's own `newest` order. A small catalog (one to three products) gets its own composition — the heading, a line and
 * the way to the whole catalog in a column beside large cards — instead of a heading over a mostly empty row; a larger one is the usual shelf.
 */
export function NewArrivals({ products }: { products: Product[] }) {
  const t = useT();
  if (products.length <= 3) {
    return (
      <section aria-labelledby="featured-title" className="container-page mt-16 sm:mt-24">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
          <div className="lg:sticky lg:top-36 lg:self-start lg:pt-6">
            <p className="text-kicker text-accent-700">{t("nav.newArrivals")}</p>
            <h2 id="featured-title" className="text-display mt-3 text-balance">{t("home.featured")}</h2>
            <p className="text-body mt-4 max-w-sm text-ink-soft">{t("home.featuredText")}</p>
            <ButtonLink href="/products?sort=newest" size="lg" variant="outline" className="mt-7">{t("home.allProducts")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
          </div>
          <ProductGrid products={products} priorityCount={3} capped={false} />
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby="featured-title" className="container-page mt-16 sm:mt-24">
      <SectionHeading id="featured-title" kicker={t("nav.newArrivals")} title={t("home.featured")} description={t("home.featuredText")} link={{ label: t("home.viewAll"), href: "/products?sort=newest" }} />
      <ProductGrid products={products} variant="rail" priorityCount={4} />
    </section>
  );
}

/**
 * The most ordered products: the API's own `popular` order, which lists only products somebody ordered in the last 90 days. Products already shown above are not
 * repeated, and a shelf needs at least four (a "most ordered" shelf of one or two reads as empty and claims little).
 */
export function Popular({ shown }: { shown: Product[] }) {
  const t = useT();
  const page = useCatalogPage({ sort: "popular", pageSize: 12 });
  const seen = new Set(shown.map((p) => p.id));
  const items = (page.result?.products ?? []).filter((p) => !seen.has(p.id)).slice(0, 4);
  if (items.length < 4) return null;
  return (
    <section aria-labelledby="popular-title" className="container-page mt-20 sm:mt-24">
      <Reveal>
        <SectionHeading id="popular-title" kicker={t("home.popular.kicker")} title={t("home.popular.title")} description={t("home.popular.text")} link={{ label: t("home.viewAll"), href: "/products?sort=popular" }} />
        <ProductGrid products={items} variant="rail" />
      </Reveal>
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
  // the large picture is a real product photograph or nothing: a sale product without one is listed, never blown up as a placeholder
  const lead = reduced.find((p) => hasPhoto(p.images[0]));
  return (
    <section aria-labelledby="offers-title" className="mt-20 bg-accent-50 sm:mt-28">
      <Reveal className={cn("container-page grid items-stretch gap-8 py-10 sm:py-14 lg:gap-16", lead && "lg:grid-cols-2")}>
        {/* the lead picture repeats its link below, so it is skipped by keyboard and screen readers */}
        {lead && <Link href={`/products/${lead.slug}`} tabIndex={-1} aria-hidden="true" className="group relative block aspect-[4/3] overflow-hidden rounded-card bg-surface lg:aspect-auto lg:min-h-96">
          <Image src={lead.images[0].src} alt="" fill sizes="(min-width:1024px) 50vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
        </Link>}
        <div className="flex flex-col justify-center">
          <p className="text-kicker text-accent-700">{t("home.offers.eyebrow")}</p>
          <h2 id="offers-title" className="text-h1 mt-3 text-balance">{t("home.offers.title")}</h2>
          <p className="text-body mt-3 max-w-md text-ink-soft">{t("home.offers.text")}</p>
          <ul className="mt-7 border-t border-accent-600/40">
            {reduced.map((p) => (
              <li key={p.id} className="border-b border-accent-600/40">
                <Link href={`/products/${p.slug}`} className="group flex items-center gap-4 py-4">
                  <ProductImage image={{ ...p.images[0], alt: "" }} sizes="64px" className="size-16 shrink-0 rounded-control" />
                  <span className="min-w-0 flex-1">
                    <span className="font-display block text-lg leading-tight underline-offset-4 group-hover:underline sm:text-xl">{p.name}</span>
                    <Price price={p.price} compareAt={p.compareAtPrice} unit={p.unit} className="mt-1" />
                  </span>
                  <ArrowRight aria-hidden className="size-5 shrink-0 text-accent-700 transition-transform group-hover:translate-x-1" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </section>
  );
}

/** The wholesale collection: the API's own `wholesale` filter, newest first (no "featured" flag exists, nothing is ranked in the browser). */
const WHOLESALE_QUERY: CatalogQuery = { wholesaleOnly: true, sort: "newest", pageSize: 4 };

/**
 * Buying in quantity: the explanation, one real price table and the products with quantity pricing, in ONE section. Hidden when there are none or when the call
 * fails. A product already shown in "latest products" is not listed a second time (its prices still serve as the example), and fewer than three others are
 * not listed at all: a lone card under a dark band reads as an empty shelf, and the button leads to them.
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
    <section aria-labelledby="wholesale-title" className="mt-20 sm:mt-28">
      <Reveal className="on-deep bg-brand-900 text-white">
        <div className="grid lg:grid-cols-2">
          <div aria-hidden className="relative min-h-52 lg:min-h-[30rem]"><EditorialPhoto name="supplies" sizes="(min-width:1024px) 50vw, 100vw" /></div>
          <div className="px-4 py-10 sm:px-6 sm:py-14 lg:px-16">
            <p className="text-kicker text-ochre-300">{t("home.promo.eyebrow")}</p>
            <h2 id="wholesale-title" className="text-h1 mt-3 text-balance text-white">{t("home.promo.title")}</h2>
            <p className="text-body mt-3 max-w-md text-brand-100">{t("home.promo.description")}</p>
            <p className="text-body mt-2 max-w-md text-brand-100">{t("home.promo.rules")}</p>
            {example && (
              // A real shelf label: this product's own quantity prices.
              <div className="mt-6 max-w-md rounded-card bg-surface p-4 text-ink">
                <PriceTiersTable snapshot={snapshotFor(example.pricing)} unit={example.unit} caption={example.name} />
              </div>
            )}
            <ButtonLink href="/products?wholesale=1" size="lg" variant="inverse" className="mt-7 w-full sm:w-auto">{t("home.promo.cta")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
          </div>
        </div>
      </Reveal>
      {others.length >= 3 && (
        <Reveal className="container-page mt-10 sm:mt-14">
          <ProductGrid products={others} />
        </Reveal>
      )}
    </section>
  );
}

/** At most this many category blocks on the home page: more is a catalog page, not a home page. */
const MAX_COLLECTIONS = 3;

/**
 * One collection per category, each loaded from the API for that category (newest first). A product already shown in "latest products" is never repeated, and a
 * category with fewer than three others renders nothing (a lone product under a big heading reads as an empty shelf; the mosaic already leads to it).
 */
export function Collections({ categories, shown, total }: { categories: Category[]; shown: Product[]; total: number }) {
  if (total <= shown.length) return null;
  const shownIds = new Set(shown.map((p) => p.id));
  return (
    <>
      {categories.slice(0, MAX_COLLECTIONS).map((category) => <Collection key={category.slug} category={category} shownIds={shownIds} />)}
    </>
  );
}

function Collection({ category, shownIds }: { category: Category; shownIds: Set<string> }) {
  const t = useT();
  const page = useCatalogPage({ category: category.slug, sort: "newest", pageSize: 4 + shownIds.size });
  const items = (page.result?.products ?? []).filter((p) => !shownIds.has(p.id)).slice(0, 4);
  if (items.length < 3) return null;
  return (
    <section aria-labelledby={`cat-${category.slug}`} className="container-page mt-20 sm:mt-28">
      <Reveal>
        <SectionHeading id={`cat-${category.slug}`} title={category.name} description={category.description || undefined} link={{ label: t("home.viewAll"), href: `/products?category=${category.slug}` }} />
        <ProductGrid products={items} />
      </Reveal>
    </section>
  );
}
