import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/states";
import { CategoryRouteView } from "@/features/catalog/category-route-view";
import { isLocale, locales } from "@/i18n/config";
import { getT } from "@/i18n/server";

/**
 * Category landing page. Category and product data are loaded by the browser; this route renders a loading shell
 * until the API confirms whether the category exists and returns its products.
 */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale, slug: "categorie" }));
}

/** Generic on purpose: the shell serves every slug, so it declares no canonical URL; the browser fills in the real record (`lib/seo/head-tags.ts`). */
export async function generateMetadata({ params }: PageProps<"/[locale]/categories/[slug]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  return { title: t("catalog.shop"), description: t("site.description") };
}

export default function CategoryPage() {
  return <Suspense fallback={<div className="container-page py-8"><Skeleton className="h-96 w-full" /></div>}><CategoryRouteView /></Suspense>;
}
