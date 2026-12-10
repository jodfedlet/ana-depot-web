import { AdminPageHeader } from "@/features/admin/page-header";
import { InventoryView } from "@/features/admin/inventory";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.inventory.title")} />
      <AdminPageHeader title={t("admin.inventory.title")} description={t("admin.inventory.subtitle")} />
      <InventoryView />
    </>
  );
}
