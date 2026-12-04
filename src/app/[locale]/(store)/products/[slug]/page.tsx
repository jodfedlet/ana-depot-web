import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/states";
import { ProductPageView } from "@/features/product/product-page-view";
import { isLocale, locales } from "@/i18n/config";
import { getT } from "@/i18n/server";

/** Product details are fetched by the browser through the direct Spring Boot API client. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale, slug: "produit" }));
}

/** Generic on purpose: the shell serves every slug, so it declares no canonical URL; the browser fills in the real record (`lib/seo/head-tags.ts`). */
export async function generateMetadata({ params }: PageProps<"/[locale]/products/[slug]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  return { title: t("catalog.allProducts"), description: t("site.description") };
}

/** Unknown products are reported by the client after the API responds. */
export default function ProductPage() {
  return <Suspense fallback={<div className="container-page py-8"><Skeleton className="h-96 w-full" /></div>}><ProductPageView /></Suspense>;
}
