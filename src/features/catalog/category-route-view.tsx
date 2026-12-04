"use client";

import { useLocale, useT } from "@/i18n/provider";
import { useCategories } from "@/lib/api/catalog-hooks";
import { useRouteParam } from "@/lib/routing/use-route-param";
import { categoryHead, missingHead } from "@/lib/seo/head-tags";
import { browserSiteOrigin } from "@/lib/seo/site";
import { usePageHead } from "@/lib/seo/use-page-head";
import { CatalogView } from "./catalog-view";

/** `/categories/<slug>`: the category named by the URL. Keyed by slug: another category starts from a clean state. */
export function CategoryRouteView() {
  const slug = useRouteParam();
  return <CategoryBySlug key={slug} slug={slug} />;
}

function CategoryBySlug({ slug }: { slug: string }) {
  const t = useT();
  const locale = useLocale();
  // The shared category list the page already needs (no extra request). An active category missing from it does not exist for customers.
  const { dtos, loading, error } = useCategories();
  const dto = dtos.find((c) => c.slug === slug);
  usePageHead(dto ? categoryHead(dto, locale, t, browserSiteOrigin()) : !loading && error == null ? missingHead() : null);
  return <CatalogView query={{ category: slug, page: 1 }} mode="browse" basePath="/products" />;
}
