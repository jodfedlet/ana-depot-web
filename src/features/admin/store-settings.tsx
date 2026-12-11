
import { CheckCircle2, CircleDashed } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/states";
import { useT } from "@/i18n/provider";
import { siteConfig } from "@/config/site";
import { AdminErrorState } from "@/components/ui/admin-error";
import { getPickupSettings } from "@/lib/api/admin/endpoints";
import { useAdminResource } from "@/lib/api/admin/hooks";
import { isConfigured } from "@/lib/admin/pickup-form";
import { PaymentMethodsSettings } from "./payment-methods";
import { OrderTermsSettings } from "./order-terms";
import { CashSettings } from "./checkout-settings";

type State = "configured" | "notConfigured" | "fixed";

function Card({ title, state, status, children, action }: { title: string; state: State; status?: string; children: ReactNode; action?: ReactNode }) {
  const t = useT();
  const tone = state === "configured" || state === "fixed" ? "success" : "neutral";
  const Icon = state === "configured" || state === "fixed" ? CheckCircle2 : CircleDashed;
  return (
    <li className="grid gap-3 border-b border-line py-5 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)_auto] md:items-start md:gap-8">
      <div className="space-y-2">
        <h2 className="text-h3">{title}</h2>
        <Badge tone={tone}><Icon aria-hidden className="size-3.5 shrink-0" />{status ?? t(`admin.settings.${state}`)}</Badge>
      </div>
      <p className="text-label max-w-2xl font-normal text-ink-soft">{children}</p>
      {action && <div className="md:justify-self-end">{action}</div>}
    </li>
  );
}

/**
 * Store settings overview. Missing pickup data does not hide the rest of the page.
 * Customer mail and staff permissions already have defaults, so they are shown as configured.
 */
export function StoreSettings() {
  const t = useT();
  const res = useAdminResource("pickup-settings", (signal) => getPickupSettings({ signal }));
  const pickup = res.data;
  const pickupOk = pickup != null && isConfigured(pickup);
  return (
    <div className="space-y-8">
      <ul className="[&>li:first-child]:pt-0">
        <Card title={t("admin.settings.identityTitle")} state="fixed">{t("admin.settings.identityText", { name: siteConfig.name })}</Card>
        {res.error != null && !pickup ? (
          <li className="border-b border-line py-5"><AdminErrorState error={res.error} onRetry={res.reload} /></li>
        ) : !pickup ? (
          <li className="border-b border-line py-5"><Skeleton className="h-32 w-full" /></li>
        ) : (
          <>
            <Card title={t("admin.settings.pickupTitle")} state={pickupOk ? "configured" : "notConfigured"} action={<ButtonLink href="/admin/pickup-settings" variant="outline">{t("admin.settings.manage")}</ButtonLink>}>
              {pickupOk ? t("admin.settings.pickupTextOk") : t("admin.settings.pickupTextMissing")}
            </Card>
            <Card title={t("admin.settings.holdTitle")} state="configured" action={<ButtonLink href="/admin/pickup-settings" variant="outline">{t("admin.settings.manage")}</ButtonLink>}>
              {pickup.holdPeriodDays ? t("admin.settings.holdValue", { days: pickup.holdPeriodDays }) : t("admin.settings.holdDefault", { days: pickup.effectiveHoldPeriodDays ?? 0 })}
            </Card>
          </>
        )}
        <Card title={t("admin.settings.currenciesTitle")} state="fixed">{t("admin.settings.currenciesText")}</Card>
        <Card title={t("admin.settings.notificationsTitle")} state="configured" status={t("admin.settings.notificationsStatus")}>{t("admin.settings.notificationsText")}</Card>
        <Card title={t("admin.settings.staffTitle")} state="configured" status={t("admin.settings.staffStatus")} action={<ButtonLink href="/admin/team" variant="outline">{t("admin.settings.staffManage")}</ButtonLink>}>
          {t("admin.settings.staffText")}
        </Card>
        <Card title={t("admin.settings.legalTitle")} state="configured">{t("admin.settings.legalText")}</Card>
      </ul>
      <section id="order-terms" aria-label={t("adminTerms.title")} className="scroll-mt-20"><OrderTermsSettings /></section>
      <section id="payment-methods" aria-labelledby="payment-methods-title" className="scroll-mt-20 space-y-4">
        <div>
          <h2 id="payment-methods-title" className="text-h2">{t("admin.settings.paymentsTitle")}</h2>
          <p className="text-label mt-1 font-normal text-ink-soft">{t("admin.settings.paymentsText")}</p>
        </div>
        <CashSettings />
        <PaymentMethodsSettings />
      </section>
    </div>
  );
}
