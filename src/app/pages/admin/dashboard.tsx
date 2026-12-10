import { AdminPageHeader } from "@/features/admin/page-header";
import { Dashboard } from "@/features/admin/dashboard";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.dashboard.title")} />
      <AdminPageHeader title={t("admin.dashboard.title")} description={t("admin.dashboard.subtitle")} />
      <Dashboard />
    </>
  );
}
