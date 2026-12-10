import { AdminPageHeader } from "@/features/admin/page-header";
import { SecurityView } from "@/features/admin/security";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("adminSecurity.title")} />
      <AdminPageHeader title={t("adminSecurity.title")} description={t("adminSecurity.subtitle")} />
      <SecurityView />
    </>
  );
}
