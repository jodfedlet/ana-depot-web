import { ReservationList } from "@/features/admin/reservation-list";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.list.title")} />
      <header className="mb-6">
        <h1 className="text-h1">{t("admin.list.title")}</h1>
      </header>
      <ReservationList />
    </>
  );
}
