import { Seo } from "@/components/seo/seo";
import { CatalogPage } from "@/features/catalog/catalog-page";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      {/* Every query variant (filters, sort, page, `?category=`) canonicalizes to the plain listing; category pages have their own URL. */}
      <Seo path="/products" title={t("seo.catalogTitle")} description={t("seo.catalogDescription")} />
      <CatalogPage mode="browse" basePath="/products" />
    </>
  );
}
