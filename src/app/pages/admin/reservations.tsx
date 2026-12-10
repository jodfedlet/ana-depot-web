import { AdminPageHeader } from "@/features/admin/page-header";
import { ReservationList } from "@/features/admin/reservation-list";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.list.title")} />
      <AdminPageHeader title={t("admin.list.title")} />
      <ReservationList />
    </>
  );
}
