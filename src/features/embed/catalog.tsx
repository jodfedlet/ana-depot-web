"use client";

import { ProductGrid } from "@/features/catalog/product-card";
import { ApiErrorState } from "@/components/ui/api-error";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useT } from "@/i18n/provider";
import { useCatalogPage } from "@/lib/api/catalog-hooks";
import { HOME_QUERY } from "@/lib/catalog-query";

/** Public catalog for another site. Same product cards and the same catalog API as the storefront. No administration. */
export function EmbedCatalog() {
  const t = useT();
  const page = useCatalogPage(HOME_QUERY);
  if (page.loading && !page.result) return <div className="p-4" role="status" aria-label={t("common.loading")}><Skeleton className="h-8 w-48" /><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="aspect-[3/4]" />)}</div></div>;
  if (page.error && !page.result) return <div className="p-4"><ApiErrorState error={page.error} onRetry={page.reload} /></div>;
  const products = page.result?.products ?? [];
  if (!products.length) return <div className="p-4"><h1 className="sr-only">{t("home.emptyTitle")}</h1><EmptyState title={t("home.emptyTitle")} description={t("home.emptyText")} /></div>;
  return (
    <div className="p-3 sm:p-4">
      <h1 className="sr-only">{t("home.featured")}</h1>
      <ProductGrid products={products} priorityCount={2} />
    </div>
  );
}
