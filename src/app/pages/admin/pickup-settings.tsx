import { AdminPageHeader } from "@/features/admin/page-header";
import { PickupSettingsPage } from "@/features/admin/pickup-settings-form";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.pickupSettings.title")} />
      <AdminPageHeader title={t("admin.pickupSettings.title")} description={t("admin.pickupSettings.subtitle")} />
      <PickupSettingsPage />
    </>
  );
}
