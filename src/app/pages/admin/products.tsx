import { AdminPageHeader } from "@/features/admin/page-header";
import { ProductList } from "@/features/admin/products/product-list";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.products.title")} />
      <AdminPageHeader title={t("admin.products.title")} description={t("admin.products.subtitle")} />
      <ProductList />
    </>
  );
}
