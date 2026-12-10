import { AdminPageHeader } from "@/features/admin/page-header";
import { PaymentsView } from "@/features/admin/payments";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.payments.title")} />
      <AdminPageHeader title={t("admin.payments.title")} description={t("admin.payments.subtitle")} />
      <PaymentsView />
    </>
  );
}
