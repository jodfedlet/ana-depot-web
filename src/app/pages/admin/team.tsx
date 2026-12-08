import { TeamView } from "@/features/admin/team";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("adminTeam.title")} />
      <header className="mb-6">
        <h1 className="text-h1">{t("adminTeam.title")}</h1>
        <p className="text-body mt-1 text-ink-soft">{t("adminTeam.subtitle")}</p>
      </header>
      <TeamView />
    </>
  );
}
