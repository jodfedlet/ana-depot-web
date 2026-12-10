import { AdminPageHeader } from "@/features/admin/page-header";
import { ReportsView } from "@/features/admin/reports";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.reports.title")} />
      <AdminPageHeader title={t("admin.reports.title")} description={t("admin.reports.subtitle")} />
      <ReportsView />
    </>
  );
}
