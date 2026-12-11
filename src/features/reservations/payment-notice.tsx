import { useT } from "@/i18n/provider";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { byPaymentTiming, methodLabelKey, type CheckoutMethod } from "@/lib/payments/methods";

/** A method's name as announced to a shopper. The card may cover only some of the store's currencies: it says which, so it is never announced for a price it cannot charge. */
export function useMethodName() {
  const t = useT();
  const { currencies } = usePaymentCapabilities();
  return (m: CheckoutMethod) => (m === "STRIPE_CHECKOUT" && currencies.length < SUPPORTED_CURRENCIES.length ? `${t(methodLabelKey(m))} · ${currencies.join(", ")}` : t(methodLabelKey(m)));
}

/**
 * How an order can be paid, from the SERVER's list of enabled methods: a method is named only while the store offers it. While the list is unknown (loading, failure,
 * orders closed) nothing is named.
 */
export function PaymentNotice({ className }: { className?: string }) {
  const t = useT();
  const { methods } = usePaymentCapabilities();
  const name = useMethodName();
  const groups = byPaymentTiming(methods ?? []);
  const sentence = (group: (typeof groups)[number], i: number) =>
    t(group.timing === "online" ? "payNotice.online" : i > 0 ? "payNotice.orLater" : "payNotice.later", { list: group.methods.map(name).join(", ") });
  return <p className={className}>{groups.length ? groups.map(sentence).join(" ") : t("payNotice.generic")}</p>;
}
