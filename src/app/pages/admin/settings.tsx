import { StoreSettings } from "@/features/admin/store-settings";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.settings.title")} />
      <header className="mb-6">
        <h1 className="text-h1">{t("admin.settings.title")}</h1>
        <p className="text-body mt-1 text-ink-soft">{t("admin.settings.subtitle")}</p>
      </header>
      <StoreSettings />
    </>
  );
}
