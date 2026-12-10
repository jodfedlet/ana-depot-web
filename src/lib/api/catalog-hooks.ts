
import { useMemo, useSyncExternalStore } from "react";
import type { Locale } from "@/i18n/config";
import { useLocale } from "@/i18n/provider";
import type { CatalogQuery, CatalogResult, Category, FacetGroup, Product } from "../catalog-types";
import { DEFAULT_PAGE_SIZE } from "../catalog-query";
import type { CategoryDto, PageDto, ProductDto } from "./dto";
import { ApiError } from "./http";
import { cachedCategories, getCatalogRevision, subscribeCatalogInvalidation } from "./catalog-cache";
import { pickText, toCategory, toProduct } from "./map-catalog";
import { getCategory, getProduct, listCategories, searchProducts, toApiQuery } from "./public";
import { type Resource, useApiResource } from "./use-resource";

function useCatalogRevision() {
  return useSyncExternalStore(subscribeCatalogInvalidation, getCatalogRevision, () => 0);
}

export function useCategories(): { categories: Category[]; dtos: CategoryDto[]; loading: boolean; error: unknown; reload: () => void } {
  const locale = useLocale();
  const revision = useCatalogRevision();
  const { data, loading, error, reload } = useApiResource(`categories:${revision}`, () => cachedCategories(listCategories));
  const dtos = useMemo(() => [...(data ?? [])].sort((a, b) => a.displayOrder - b.displayOrder), [data]);
  const categories = useMemo(() => dtos.map((d) => toCategory(d, locale)), [dtos, locale]);
  return { categories, dtos, loading, error, reload };
}

export interface CatalogPageState {
  result: CatalogResult | undefined;
  facets: FacetGroup[];
  /** A request for the current query is running (the previous page, if any, stays in `result`). */
  loading: boolean;
  error: unknown;
  /** The selected category does not exist (404 from the API). */
  categoryMissing: boolean;
  reload: () => void;
}

/** Filterable CHOICE attributes of the selected category as filter groups: no counts, because the API does not provide them. */
function facetsOf(category: CategoryDto | undefined, locale: Locale): FacetGroup[] {
  return (category?.attributes ?? [])
    .filter((a) => a.filterable && a.type === "CHOICE" && a.options.length > 0)
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((a) => ({ key: a.key, name: pickText(a.label, locale), values: [...a.options].sort((x, y) => x.displayOrder - y.displayOrder).map((o) => ({ id: o.code, label: pickText(o.label, locale) || o.code })) }));
}

export function useCatalogPage(query: CatalogQuery): CatalogPageState {
  const locale = useLocale();
  const revision = useCatalogRevision();
  const { dtos } = useCategories();
  const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
  const key = `${JSON.stringify(toApiQuery(query, pageSize))}:catalog:${revision}`;
  const page = useApiResource<PageDto<ProductDto>>(key, (signal) => searchProducts(query, pageSize, { signal }));
  const category = useApiResource<CategoryDto>(query.category ? `category:${query.category}:catalog:${revision}` : null, (signal) => getCategory(query.category as string, { signal }));

  const names = useMemo(() => new Map(dtos.map((c) => [c.slug, pickText(c.name, locale)])), [dtos, locale]);
  const result = useMemo<CatalogResult | undefined>(() => {
    const data = page.data;
    if (!data) return undefined;
    return {
      products: data.items.map((p) => toProduct(p, locale, undefined, names.get(p.categorySlug))).filter((p): p is Product => p !== null),
      total: data.totalItems,
      page: data.page + 1,
      pageCount: Math.max(1, data.totalPages),
      pageSize: data.size,
    };
  }, [page.data, locale, names]);

  const categoryMissing = category.error instanceof ApiError && category.error.problem.status === 404;
  return {
    result,
    facets: useMemo(() => facetsOf(category.data, locale), [category.data, locale]),
    loading: page.loading,
    error: page.error ?? (categoryMissing ? undefined : category.error),
    categoryMissing,
    reload: () => { page.reload(); category.reload(); },
  };
}

export interface ProductPageState {
  product: Product | null | undefined;
  /** Same category, other products, for the "you may also like" row. */
  related: Product[];
  notFound: boolean;
  loading: boolean;
  error: unknown;
  reload: () => void;
}

/** One published product by slug (or id) with its category (for variant and specification names) and a few neighbours. */
export function useProductPage(slug: string): ProductPageState {
  const locale = useLocale();
  const revision = useCatalogRevision();
  const productRes: Resource<ProductDto> = useApiResource(`product:${slug}:catalog:${revision}`, (signal) => getProduct(slug, { signal }));
  const categorySlug = productRes.data?.categorySlug;
  const categoryRes = useApiResource<CategoryDto>(categorySlug ? `category:${categorySlug}:catalog:${revision}` : null, (signal) => getCategory(categorySlug as string, { signal }));
  const relatedRes = useApiResource<PageDto<ProductDto>>(categorySlug ? `related:${categorySlug}:catalog:${revision}` : null, (signal) => searchProducts({ category: categorySlug }, 5, { signal }));

  const notFound = productRes.error instanceof ApiError && productRes.error.problem.status === 404;
  const dto = productRes.data;
  // Keep the loaded product only while it is the one asked for (a stale answer of the previous slug must not be shown).
  const current = dto && (dto.slug === slug || dto.id === slug) ? dto : undefined;
  const product = useMemo(() => (current ? toProduct(current, locale, categoryRes.data) : undefined), [current, locale, categoryRes.data]);
  const related = useMemo(
    () => (relatedRes.data?.items ?? []).filter((p) => p.id !== current?.id).slice(0, 4).map((p) => toProduct(p, locale)).filter((p): p is Product => p !== null),
    [relatedRes.data, current, locale],
  );
  return {
    product: notFound ? null : current ? product : undefined,
    related,
    notFound,
    // the category answer completes the variant labels: wait for it so options are never shown under raw ids
    loading: productRes.loading || (!!categorySlug && categoryRes.loading && !categoryRes.error),
    error: notFound ? undefined : productRes.error,
    reload: () => { productRes.reload(); categoryRes.reload(); relatedRes.reload(); },
  };
}
