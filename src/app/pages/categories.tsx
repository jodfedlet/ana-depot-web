import { Seo } from "@/components/seo/seo";
import { ApiErrorState } from "@/components/ui/api-error";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { CategoryGrid } from "@/features/home/sections";
import { useT } from "@/i18n/provider";
import { useCategories } from "@/lib/api/catalog-hooks";

/** Every active category of the store. */
export function Component() {
  const t = useT();
  const { categories, loading, error, reload } = useCategories();
  return (
    <>
      <Seo path="/categories" title={t("home.categories")} description={t("home.categoriesText")} />
      <PageHeader title={t("home.categories")} description={t("home.categoriesText")} />
      <div className="container-page py-8 sm:py-10">
        <h2 className="sr-only">{t("home.categories")}</h2>
        {categories.length > 0 ? <CategoryGrid categories={categories} />
          : error != null ? <ApiErrorState error={error} onRetry={reload} />
          : loading ? <div role="status" aria-label={t("common.loading")}><Skeleton className="h-48 w-full" /></div>
          : <EmptyState title={t("home.emptyTitle")} description={t("home.emptyText")} />}
      </div>
    </>
  );
}
