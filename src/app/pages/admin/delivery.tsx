import { AdminPageHeader } from "@/features/admin/page-header";
import { DeliveryZones } from "@/features/admin/delivery-zones";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("adminDelivery.title")} />
      <AdminPageHeader title={t("adminDelivery.title")} description={t("adminDelivery.subtitle")} />
      <DeliveryZones />
    </>
  );
}
