import { AdminPageHeader } from "@/features/admin/page-header";
import { TeamView } from "@/features/admin/team";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("adminTeam.title")} />
      <AdminPageHeader title={t("adminTeam.title")} description={t("adminTeam.subtitle")} />
      <TeamView />
    </>
  );
}
