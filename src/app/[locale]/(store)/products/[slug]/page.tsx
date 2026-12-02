import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/states";
import { ProductPageView } from "@/features/product/product-page-view";
import { isLocale, locales } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";

/**
 * Product details are fetched by the browser through the direct Spring Boot API client.
 * Metadata is intentionally generic because the Next.js server does not fetch business data.
 */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale, slug: "produit" }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/products/[slug]">): Promise<Metadata> {
  const { locale, slug: raw } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  const slug = decodeURIComponent(raw);
  return pageMetadata({ locale, path: `/products/${slug}`, title: t("catalog.allProducts"), description: t("site.description") });
}

async function Content({ params }: Pick<PageProps<"/[locale]/products/[slug]">, "params">) {
  const { locale, slug: raw } = await params;
  if (!isLocale(locale)) notFound();
  return <ProductPageView key={raw} slug={decodeURIComponent(raw)} />;
}

/** Unknown products are reported by the client after the API responds. */
export default function ProductPage(props: PageProps<"/[locale]/products/[slug]">) {
  return <Suspense fallback={<div className="container-page py-8"><Skeleton className="h-96 w-full" /></div>}><Content params={props.params} /></Suspense>;
}
