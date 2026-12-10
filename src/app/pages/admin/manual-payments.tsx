import { AdminPageHeader } from "@/features/admin/page-header";
import { ManualPaymentsQueue } from "@/features/admin/manual-payments";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.manualPay.queueTitle")} />
      <AdminPageHeader title={t("admin.manualPay.queueTitle")} />
      <ManualPaymentsQueue />
    </>
  );
}
