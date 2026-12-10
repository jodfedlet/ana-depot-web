import { AdminPageHeader } from "@/features/admin/page-header";
import { NotificationsView } from "@/features/admin/notifications";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("adminNotif.title")} />
      <AdminPageHeader title={t("adminNotif.title")} description={t("adminNotif.subtitle")} />
      <NotificationsView />
    </>
  );
}
