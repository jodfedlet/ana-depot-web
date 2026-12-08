import { ManualPaymentsQueue } from "@/features/admin/manual-payments";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.manualPay.queueTitle")} />
      <header className="mb-6">
        <h1 className="text-h1">{t("admin.manualPay.queueTitle")}</h1>
      </header>
      <ManualPaymentsQueue />
    </>
  );
}
