import { NewDeliveryZone } from "@/features/admin/delivery-zone-editor";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("adminDelivery.form.createTitle")} />
      <NewDeliveryZone />
    </>
  );
}
