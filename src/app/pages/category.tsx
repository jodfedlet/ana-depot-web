import { useParams } from "react-router";
import { Seo } from "@/components/seo/seo";
import { CatalogView } from "@/features/catalog/catalog-view";
import { useLocale, useT } from "@/i18n/provider";
import { useCategories } from "@/lib/api/catalog-hooks";
import { categoryPageSeo } from "@/lib/seo/pages";
import { siteOrigin } from "@/lib/seo/site";

/**
 * Category landing page. Category and product data are loaded by the browser; the view reports a category the API does not know (and marks it noindex).
 * The head becomes the category's own (name, description, image, breadcrumb JSON-LD) once the categories answered: the same request the view uses (shared query).
 */
export function Component() {
  const t = useT();
  const locale = useLocale();
  const slug = useParams().slug ?? "";
  const category = useCategories().categories.find((c) => c.slug === slug);
  return (
    <>
      <Seo path={`/categories/${slug}`} title={t("catalog.shop")} description={t("site.description")} />
      {category && <Seo level={2} {...categoryPageSeo({ slug, name: category.name, description: category.description, image: category.image?.src }, locale, t, siteOrigin())} />}
      <CatalogView key={slug} query={{ category: slug, page: 1 }} mode="browse" basePath="/products" />
    </>
  );
}
