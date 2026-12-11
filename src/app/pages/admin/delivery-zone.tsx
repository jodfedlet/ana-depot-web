import { useParams } from "react-router";
import { DeliveryZoneEditor } from "@/features/admin/delivery-zone-editor";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  const id = useParams().id ?? "";
  return (
    <>
      <Seo area="admin" title={t("adminDelivery.title")} />
      <DeliveryZoneEditor key={id} id={id} />
    </>
  );
}
