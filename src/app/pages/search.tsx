import { Seo } from "@/components/seo/seo";
import { CatalogPage } from "@/features/catalog/catalog-page";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo title={t("catalog.search")} noindex nofollow />
      <CatalogPage mode="search" basePath="/search" />
    </>
  );
}
