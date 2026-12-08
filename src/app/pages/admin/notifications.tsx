import { NotificationsView } from "@/features/admin/notifications";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("adminNotif.title")} />
      <header className="mb-6">
        <h1 className="text-h1">{t("adminNotif.title")}</h1>
        <p className="text-body mt-1 text-ink-soft">{t("adminNotif.subtitle")}</p>
      </header>
      <NotificationsView />
    </>
  );
}
