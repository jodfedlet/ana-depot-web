import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/states";
import { notFound } from "next/navigation";
import { CatalogView } from "@/features/catalog/catalog-view";
import { isLocale, locales } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";

/**
 * Category landing page. Category and product data are loaded by the browser; this route renders a loading shell
 * until the API confirms whether the category exists and returns its products.
 */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale, slug: "categorie" }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/categories/[slug]">): Promise<Metadata> {
  const { locale, slug: raw } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  const slug = decodeURIComponent(raw);
  return pageMetadata({ locale, path: `/categories/${slug}`, title: t("catalog.shop"), description: t("site.description") });
}

async function Content({ params }: Pick<PageProps<"/[locale]/categories/[slug]">, "params">) {
  const { locale, slug: raw } = await params;
  if (!isLocale(locale)) notFound();
  const slug = decodeURIComponent(raw);
  return <CatalogView key={slug} query={{ category: slug, page: 1 }} mode="browse" basePath="/products" />;
}

export default function CategoryPage(props: PageProps<"/[locale]/categories/[slug]">) {
  return <Suspense fallback={<div className="container-page py-8"><Skeleton className="h-96 w-full" /></div>}><Content params={props.params} /></Suspense>;
}
