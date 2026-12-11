
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLocale, useT } from "@/i18n/provider";
import { startCardPayment, type PayerAccess } from "@/lib/api/online-payments";
import { usePaymentOptions } from "@/lib/api/online-payment-hooks";
import { formatMoney } from "@/lib/money";
import { acceptsOnlinePayment, splitDue } from "@/lib/payments/online";
import type { CustomerReservation } from "@/lib/reservations/customer-view";

/**
 * Card payment of ONE order (hosted Stripe Checkout). Shown only while the SERVER says this order can be paid online (`canPayOnline`) and offers the currency; one button
 * per currency still owed, never a combined total, never a conversion. A session is created only on click; success is never decided here: the return page asks the backend.
 */
export function OnlinePayPanel({ view, access }: { view: CustomerReservation; access: PayerAccess | null }) {
  const t = useT();
  const locale = useLocale();
  const { currencies, loading, online: onlineStatus } = usePaymentOptions();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; uncertain: boolean } | null>(null);

  // Coming back with the browser's back button can restore this page with the button still busy: reset it.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(null); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const payable = view.order ? view.order.canPayOnline : acceptsOnlinePayment(view.status);
  if (loading || !payable || view.payment.status === "paid") return null;
  // switched on but the provider cannot be reached: say so instead of silently offering nothing (the order is unaffected)
  if (currencies.length === 0) return onlineStatus === "temporarily_unavailable" ? <Alert tone="info" live="polite">{t("onlinePay.temporarilyUnavailable")}</Alert> : null;
  const { online } = splitDue(view.balances, currencies);
  if (online.length === 0) return null;

  const pay = async (currency: string) => {
    if (!access) { setError({ key: "apiErrors.session_expired", uncertain: false }); return; }
    setBusy(currency);
    setError(null);
    const result = await startCardPayment(view.reference, currency, access);
    if (!result.ok) { setError({ key: result.errorKey, uncertain: result.uncertain }); setBusy(null); } // on success the button stays busy until the page unloads
  };

  return (
    <div className="space-y-3" data-testid="online-pay">
      <p className="text-caption flex items-center gap-1.5 text-ink-soft"><Lock aria-hidden className="size-3.5 shrink-0" />{t("onlinePay.secureStripe")}</p>
      {online.map((b) => (
        <Button key={b.currency} full size="lg" loading={busy === b.currency} disabled={busy !== null || !access} onClick={() => pay(b.currency)}>
          {busy === b.currency ? t("onlinePay.payButtonBusy") : t("onlinePay.payButton", { amount: formatMoney(b.due, locale) })}
        </Button>
      ))}
      <p className="text-caption text-ink-muted">{online.length > 1 ? `${t("onlinePay.payOneCurrency")} ` : ""}{t("onlinePay.redirectNote")}</p>
      {error && <Alert tone="danger" live="assertive">{t(error.key as never)}{error.uncertain && <span className="mt-1 block">{t("reserve.review.uncertain")}</span>}</Alert>}
    </div>
  );
}
