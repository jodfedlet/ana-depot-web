import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChoiceCard } from "@/features/checkout/choice-card";
import { MethodIcon } from "@/features/payments/method-icon";
import { useT } from "@/i18n/provider";
import { apiErrorKey } from "@/lib/api/errors";
import { getPaymentOptions } from "@/lib/api/online-payments";
import { changePaymentMethod } from "@/lib/api/public";
import { useApiResource } from "@/lib/api/use-resource";
import { methodLabelKey, offeredMethods, type CheckoutMethod } from "@/lib/payments/methods";
import type { CustomerReservation } from "@/lib/reservations/customer-view";

/**
 * Another way to pay the SAME order (after a failed card payment, for example): no second order, no second charge. Offered only while the server says it may change,
 * with the methods the store currently lists for this way of receiving and this currency.
 */
export function ChangePaymentMethod({ view, onDone }: { view: CustomerReservation; onDone: () => void }) {
  const t = useT();
  const options = useApiResource("payment-options", (signal) => getPaymentOptions({ signal }));
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<CheckoutMethod | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const order = view.order;
  const currency = view.balances[0]?.currency;
  if (!order?.canChangePayment || !currency) return null;
  const listed = (options.data?.methods ?? []).filter((m) => m.fulfillments.includes(order.method.toUpperCase()) && m.currencies.includes(currency)).map((m) => m.method);
  const others = offeredMethods(listed, order.method).filter((m) => m !== order.paymentMethod);
  if (others.length === 0) return null;
  if (!open) return <Button variant="outline" size="sm" onClick={() => setOpen(true)}>{t("track.change.button")}</Button>;

  const save = async () => {
    if (!choice) return;
    setSaving(true);
    setError(undefined);
    try {
      await changePaymentMethod(view.reference, view.customer.phone, choice);
      setOpen(false);
      onDone();
    } catch (e) {
      setError(t(apiErrorKey(e)));
    }
    setSaving(false);
  };

  return (
    <fieldset className="space-y-3" data-testid="change-payment">
      <legend className="text-label font-semibold">{t("track.change.title")}</legend>
      {others.map((m) => (
        <ChoiceCard key={m} name={`change-${view.reference}`} checked={choice === m} onSelect={() => setChoice(m)} icon={<MethodIcon method={m} />} title={t(methodLabelKey(m))}>
          {t(`reserve.pay.desc.${m}`)}
        </ChoiceCard>
      ))}
      {error && <Alert tone="danger" live="assertive">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={saving} disabled={!choice} onClick={save}>{t("track.change.confirm")}</Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
      </div>
    </fieldset>
  );
}
