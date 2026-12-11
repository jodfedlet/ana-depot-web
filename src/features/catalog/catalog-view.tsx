
import { Compass, PackageSearch, SearchX } from "lucide-react";
import type { Crumb } from "@/components/ui/breadcrumbs";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/components/navigation/link";
import { cn } from "@/lib/cn";
import { ApiErrorState } from "@/components/ui/api-error";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";
import Image from "@/components/ui/smart-image";
import { EditorialPhoto } from "@/features/home/editorial-photo";
import { hasOwnPicture } from "@/features/home/category-grid";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { activeFilterCount, catalogHref } from "@/lib/catalog-query";
import type { CatalogQuery } from "@/lib/catalog-types";
import { market } from "@/config/market";
import { SUPPORTED_CURRENCIES, currencyDigits, minorToMajor } from "@/lib/money";
import { CatalogSkeleton } from "./catalog-skeleton";
import { CatalogToolbar, FilterSidebar, type CatalogFilterData } from "./filter-panel";
import { Pagination } from "./pagination";
import { ProductGrid } from "./product-card";

/**
 * The product list. Everything shown comes from the API: the list and its order (including full-text relevance), the totals, the prices and the
 * availability. The browser sends the URL's filters and renders the page it gets back; it never filters, ranks or searches a downloaded catalog.
 */
export function CatalogView({ query, mode, basePath }: { query: CatalogQuery; mode: "browse" | "search"; basePath: string }) {
  const t = useT();
  const cats = useCategories();
  const page = useCatalogPage(query);
  const { categories } = cats;
  const category = query.category ? categories.find((c) => c.slug === query.category) : undefined;

  const searching = mode === "search";
  // The two shortcuts of the navigation are collections of their own: they open with their own name.
  const collection = searching || query.category ? null : query.wholesaleOnly ? "wholesale" : query.sort === "newest" ? "new" : query.sort === "popular" ? "popular" : null;
  const collectionTitle = collection === "wholesale" ? t("nav.wholesale") : collection === "new" ? t("nav.newArrivals") : collection === "popular" ? t("home.popular.title") : null;
  const pendingTitle = searching ? (query.q ? t("catalog.resultsFor", { q: query.q }) : t("catalog.search")) : (category?.name ?? collectionTitle ?? t("catalog.allProducts"));
  if (cats.error && !cats.categories.length) return <div className="container-page py-16"><h1 className="text-h1 mb-6">{pendingTitle}</h1><ApiErrorState error={cats.error} onRetry={() => { cats.reload(); if (page.error) page.reload(); }} /></div>;   // one click retries EVERYTHING that failed (an outage fails both requests)
  if (page.categoryMissing) {
    return (
      <div className="container-page py-16">
        <Seo level={2} title={t("errorPage.notFoundTitle")} noindex />
        <h1 className="sr-only">{t("errorPage.notFoundTitle")}</h1>
        <EmptyState icon={<Compass aria-hidden />} title={t("errorPage.notFoundTitle")} description={t("errorPage.notFoundText")}>
          <ButtonLink href="/products">{t("errorPage.browse")}</ButtonLink>
        </EmptyState>
      </div>
    );
  }
  if (!page.result && page.error) return <div className="container-page py-16"><h1 className="text-h1 mb-6">{pendingTitle}</h1><ApiErrorState error={page.error} onRetry={() => { page.reload(); if (cats.error) cats.reload(); }} /></div>;
  if (!page.result) return <CatalogSkeleton title={pendingTitle} />;
  const { result } = page;

  const currency = query.currency ?? market.defaultProductCurrency; // minor digits only (both launch currencies use 2)
  const digits = currencyDigits(currency);
  const major = (n?: number) => (n === undefined ? undefined : minorToMajor(n, currency));
  const data: CatalogFilterData = {
    basePath, query, categories, facets: page.facets, brands: [], priceBounds: query.currency ? { currency: query.currency } : null,
    currencies: SUPPORTED_CURRENCIES.map((code) => ({ code })),
    priceSortNeedsCurrency: (query.sort === "price-asc" || query.sort === "price-desc") && !query.currency,
    total: result.total, digits,
    priceMajor: { min: major(query.minPrice), max: major(query.maxPrice) },
  };

  const title = pendingTitle;
  // A category opens on its own photograph, or on one of its products' when it has none.
  const categoryPicture = category && !searching ? (hasOwnPicture(category) ? category.image.src : result.products.map((p) => p.images[0].src).find((src) => src !== PLACEHOLDER_IMAGE)) : undefined;
  const media = collection ? <EditorialPhoto name={collection === "wholesale" ? "cartons" : collection === "popular" ? "counter" : "paint"} sizes="(min-width:640px) 50vw, 100vw" eager />
    : categoryPicture ? <Image src={categoryPicture} alt="" fill sizes="(min-width:640px) 50vw, 100vw" loading="eager" className="object-cover" /> : undefined;
  const description = collection === "wholesale" ? t("home.promo.rules") : collection === "new" ? t("home.featuredText") : collection === "popular" ? t("home.popular.text") : category && !searching ? category.description : undefined;
  const home = { label: t("catalog.home"), href: "/" };
  const crumbs: Crumb[] = searching ? [home, { label: t("catalog.search") }] : category ? [home, { label: t("catalog.shop"), href: "/products" }, { label: category.name }] : [home, { label: t("catalog.shop") }];
  const filters = activeFilterCount(query);
  const clear = catalogHref(basePath, query, { currency: undefined, minPrice: undefined, maxPrice: undefined, inStockOnly: false, wholesaleOnly: false, brands: [], attributes: {} }, digits);
  const stale = page.loading;

  const tab = (active: boolean) => cn("text-label inline-flex min-h-11 shrink-0 items-center border-b-3 transition-colors", active ? "border-brand-700 font-semibold text-ink" : "border-transparent text-ink-soft hover:text-ink");

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        title={title}
        description={description}
        media={media}
      >
        <p className="text-label font-semibold text-ink-soft sm:hidden">{t("catalog.count", { count: result.total })}</p>
      </PageHeader>
      {!searching && categories.length > 0 && (
        <nav aria-label={t("nav.categories")} className="border-b border-line lg:hidden">
          <ul className="container-page no-scrollbar flex gap-5 overflow-x-auto">
            <li className="shrink-0"><Link href={catalogHref(basePath, query, { category: undefined, page: undefined }, digits)} aria-current={!query.category ? "true" : undefined} className={tab(!query.category)}>{t("catalog.allCategories")}</Link></li>
            {categories.map((c) => (
              <li key={c.slug} className="shrink-0"><Link href={catalogHref(basePath, query, { category: c.slug, page: undefined }, digits)} aria-current={query.category === c.slug ? "true" : undefined} className={tab(query.category === c.slug)}>{c.name}</Link></li>
            ))}
          </ul>
        </nav>
      )}
    <div className="container-page py-4 sm:py-6">
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-10">
        <FilterSidebar data={data} />
        <div>
          <CatalogToolbar data={data} />
          {page.error != null && <ApiErrorState className="py-6" error={page.error} onRetry={page.reload} />}
          <div className={stale ? "mt-6 opacity-60 transition-opacity" : "mt-6"} aria-busy={stale}>
            {result.products.length > 0 ? (
              <>
                <h2 className="sr-only">{t("catalog.productsHeading")}</h2>
                <ProductGrid products={result.products} priorityCount={4} density="aside" />
                <Pagination page={result.page} pageCount={result.pageCount} hrefs={Array.from({ length: result.pageCount }, (_, i) => catalogHref(basePath, query, { page: i + 1 }, digits))} />
              </>
            ) : searching && !query.q ? (
              <EmptyState icon={<PackageSearch aria-hidden />} title={t("catalog.searchTitle")} description={t("catalog.searchHint")}>
                <ButtonLink href="/products">{t("catalog.browseAll")}</ButtonLink>
              </EmptyState>
            ) : (
              <EmptyState icon={<SearchX aria-hidden />} title={searching ? t("catalog.noResultsTitle", { q: query.q ?? "" }) : t("catalog.emptyFiltersTitle")} description={filters > 0 ? t("catalog.emptyFiltersText") : searching ? t("catalog.noResultsTextLimits") : t("catalog.noResultsText")}>
                {filters > 0 && <ButtonLink href={clear}>{t("catalog.clearFilters")}</ButtonLink>}
                <ButtonLink href="/products" variant="outline">{t("catalog.browseAll")}</ButtonLink>
              </EmptyState>
            )}
          </div>
          {result.products.length === 0 && searching && query.q && (
            <ul aria-label={t("catalog.browseCategories")} className="mt-2 flex flex-wrap justify-center gap-2">
              {categories.map((c) => <li key={c.slug}><ButtonLink href={`/products?category=${c.slug}`} variant="secondary" size="sm">{c.name}</ButtonLink></li>)}
            </ul>
          )}
        </div>
      </div>
    </div>
    </>
  );
}
