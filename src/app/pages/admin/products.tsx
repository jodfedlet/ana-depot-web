import { ProductList } from "@/features/admin/products/product-list";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.products.title")} />
      <header className="mb-6">
        <h1 className="text-h1">{t("admin.products.title")}</h1>
        <p className="text-body mt-1 text-ink-soft">{t("admin.products.subtitle")}</p>
      </header>
      <ProductList />
    </>
  );
}
