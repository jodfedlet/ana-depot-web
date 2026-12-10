import { AdminPageHeader } from "@/features/admin/page-header";
import { CategoryList } from "@/features/admin/categories/category-views";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.categories.title")} />
      <AdminPageHeader title={t("admin.categories.title")} description={t("admin.categories.subtitle")} />
      <CategoryList />
    </>
  );
}
