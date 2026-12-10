import { AdminPageHeader } from "@/features/admin/page-header";
import { StoreSettings } from "@/features/admin/store-settings";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.settings.title")} />
      <AdminPageHeader title={t("admin.settings.title")} description={t("admin.settings.subtitle")} />
      <StoreSettings />
    </>
  );
}
