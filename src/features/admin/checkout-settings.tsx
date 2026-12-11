import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { ActionError, AdminErrorState } from "@/components/ui/admin-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useT } from "@/i18n/provider";
import type { CheckoutSettingsDto } from "@/lib/api/admin/dto";
import { getCheckoutSettings, saveCheckoutSettings } from "@/lib/api/admin/endpoints";
import { useAction, useAdminResource } from "@/lib/api/admin/hooks";
import { announceAdminChange } from "@/lib/api/admin/signals";

/** Home delivery on or off, the cash the store accepts and whether card is offered. One record on the server: each screen changes its own fields and sends back the others as read. */
export const useCheckoutSettings = (enabled = true) => useAdminResource(enabled ? "checkout-settings" : null, (signal) => getCheckoutSettings({ signal }));

/** Cash at pickup, cash on delivery and the card switch, each on its own, with the state of the card provider. For people who may change store settings. */
export function CashSettings() {
  const t = useT();
  const res = useCheckoutSettings();
  if (res.error != null && !res.data) return <AdminErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <div role="status" aria-label={t("adminCommon.loading")}><Skeleton className="h-40 w-full" /></div>;
  return <CashForm key={String(res.data.version)} settings={res.data} reload={res.reload} />;
}

function CashForm({ settings, reload }: { settings: CheckoutSettingsDto; reload: () => void }) {
  const t = useT();
  const toast = useToast();
  const save = useAction();
  const [atPickup, setAtPickup] = useState(settings.cashAtPickup);
  const [onDelivery, setOnDelivery] = useState(settings.cashOnDelivery);
  const [cardOn, setCardOn] = useState(settings.cardPayments);
  const dirty = atPickup !== settings.cashAtPickup || onDelivery !== settings.cashOnDelivery || cardOn !== settings.cardPayments;
  const card = settings.card.status === "AVAILABLE" ? t("adminDelivery.checkout.cardAvailable", { currencies: settings.card.currencies.join(", ") })
    : t(settings.card.status === "DISABLED" ? "adminDelivery.checkout.cardDisabled" : "adminDelivery.checkout.cardUnavailable");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await save.run(() => saveCheckoutSettings({ deliveryEnabled: settings.deliveryEnabled, cashAtPickup: atPickup, cashOnDelivery: onDelivery, cardPayments: cardOn, version: settings.version }));
    if (!result.ok) return;
    toast.show({ tone: "success", message: t("adminDelivery.checkout.saved") });
    announceAdminChange();
    reload();
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-card border border-line bg-surface p-5" aria-labelledby="cash-title">
      <h3 id="cash-title" className="text-h3">{t("adminDelivery.checkout.title")}</h3>
      <Checkbox label={t("adminDelivery.checkout.cashAtPickup")} description={t("adminDelivery.checkout.cashAtPickupHint")} checked={atPickup} onChange={(e) => setAtPickup(e.target.checked)} />
      <Checkbox label={t("adminDelivery.checkout.cashOnDelivery")} description={t("adminDelivery.checkout.cashOnDeliveryHint")} checked={onDelivery} onChange={(e) => setOnDelivery(e.target.checked)} />
      {!atPickup && !onDelivery && <Alert tone="warning">{t("adminDelivery.checkout.noneWarning")}</Alert>}
      <div className="border-t border-line pt-4">
        <Checkbox label={t("adminDelivery.checkout.cardOffer")} checked={cardOn} onChange={(e) => setCardOn(e.target.checked)} />
        <p className="text-label mt-2 flex flex-wrap items-center gap-2 font-semibold">{t("adminDelivery.checkout.card")}<Badge tone={settings.card.status === "AVAILABLE" ? "success" : "neutral"}>{card}</Badge></p>
        <p className="text-caption mt-1 text-ink-muted">{t("adminDelivery.checkout.cardNote")}</p>
      </div>
      <ActionError error={save.error} onReload={reload} />
      <Button type="submit" loading={save.pending} disabled={!dirty}>{t("adminDelivery.checkout.save")}</Button>
    </form>
  );
}
