
import { Compass } from "lucide-react";
import { ApiErrorState } from "@/components/ui/api-error";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { ProductGrid } from "@/features/catalog/product-card";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";
import { productPageSeo } from "@/lib/seo/pages";
import { siteOrigin } from "@/lib/seo/site";
import { useProductPage } from "@/lib/api/catalog-hooks";
import { ProductDetails } from "./product-details";
import { ProductExperience } from "./product-experience";

/** Product page body. The product, its prices, its variants and its availability are what the API returns for this slug right now. */
export function ProductPageView({ slug }: { slug: string }) {
  const t = useT();
  const { product, related, notFound, loading, error, reload } = useProductPage(slug);

  if (notFound || product === null) {
    return (
      <div className="container-page py-16">
        <Seo level={2} title={t("errorPage.notFoundTitle")} noindex />
        <EmptyState icon={<Compass aria-hidden />} title={t("errorPage.notFoundTitle")} description={t("errorPage.notFoundText")}>
          <ButtonLink href="/products">{t("errorPage.browse")}</ButtonLink>
        </EmptyState>
      </div>
    );
  }
  if (error != null) return <div className="container-page py-16"><ApiErrorState error={error} onRetry={reload} /></div>;
  if (loading || !product) {
    return <div className="container-page py-8" role="status" aria-label={t("common.loading")}><Skeleton className="h-4 w-64" /><div className="mt-6 grid gap-12 lg:grid-cols-[7fr_5fr]"><Skeleton className="aspect-square" /><Skeleton className="h-96" /></div></div>;
  }
  return (
    <div className="container-page pb-24 pt-4 sm:pt-6 lg:pb-8">
      <Seo level={2} {...productPageSeo(product, t, siteOrigin())} />
      <Breadcrumbs items={[{ label: t("catalog.home"), href: "/" }, { label: t("catalog.shop"), href: "/products" }, ...(product.categoryName ? [{ label: product.categoryName, href: `/categories/${product.categorySlug}` }] : []), { label: product.name }]} />
      <div className="mt-3 sm:mt-6">
        <ProductExperience key={product.id} product={product}>
          <ProductDetails product={product} />
        </ProductExperience>
      </div>
      {related.length > 0 && (
        <section aria-labelledby="related-title" className="mt-16 sm:mt-24">
          <div className="mb-6 border-b border-line-strong pb-3 sm:mb-8">
            <h2 id="related-title" className="text-h2">{t("product.youMayAlsoLike")}</h2>
          </div>
          <ProductGrid products={related} />
        </section>
      )}
    </div>
  );
}
