import { PaymentNotice } from "@/features/reservations/payment-notice";
import { useLocale, useT } from "@/i18n/provider";
import { formatMoney } from "@/lib/money";
import { methodLabelKey } from "@/lib/payments/methods";
import type { CustomerReservation } from "@/lib/reservations/customer-view";

/** One sentence on the money of one order: paid, or what is still due, how and when. An order being created and a payment being confirmed are never the same thing. */
export function PaymentState({ view }: { view: CustomerReservation }) {
  const t = useT();
  const locale = useLocale();
  const closed = view.status === "rejected" || view.status === "cancelled" || view.status === "expired";
  if (closed) return <p>{t(view.payment.paid.length ? "statusPanel.pay.closedPaid" : "statusPanel.pay.closed")}</p>;
  if (view.payment.status === "paid") return <p>{t("statusPanel.pay.paid")}</p>;
  const amount = view.balances.filter((b) => b.due.amount > 0).map((b) => formatMoney(b.due, locale)).join(" · ");
  const method = view.order?.paymentMethod;
  switch (method) {
    case "CASH_ON_DELIVERY": return <p>{t("statusPanel.pay.cashOnDelivery", { amount })}</p>;
    case "CASH_AT_PICKUP": return <p>{t("statusPanel.pay.cashAtPickup", { amount })}</p>;
    case "STRIPE_CHECKOUT": return <p>{t("statusPanel.pay.card", { amount })}</p>;
    case "MONCASH":
    case "NATCASH": return <p>{t("statusPanel.pay.wallet", { amount, method: t(methodLabelKey(method)) })}</p>;
    default: return <PaymentNotice />;
  }
}
