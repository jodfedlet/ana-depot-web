import { useParams } from "react-router";
import { Seo } from "@/components/seo/seo";
import { ProductPageView } from "@/features/product/product-page-view";
import { useT } from "@/i18n/provider";

/** Product page. Until the API answers, the head is the generic catalog one; `ProductPageView` replaces it with the product's own (title, description, image, JSON-LD). */
export function Component() {
  const t = useT();
  const slug = useParams().slug ?? "";
  return (
    <>
      <Seo path={`/products/${slug}`} title={t("catalog.allProducts")} description={t("site.description")} />
      <ProductPageView key={slug} slug={slug} />
    </>
  );
}
