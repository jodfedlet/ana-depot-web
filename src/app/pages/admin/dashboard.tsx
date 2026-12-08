import { Dashboard } from "@/features/admin/dashboard";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.dashboard.title")} />
      <header className="mb-6">
        <h1 className="text-h1">{t("admin.dashboard.title")}</h1>
        <p className="text-body mt-1 text-ink-soft">{t("admin.dashboard.subtitle")}</p>
      </header>
      <Dashboard />
    </>
  );
}
