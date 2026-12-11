import { MoneyText } from "@/components/ui/price";
import { useT } from "@/i18n/provider";
import type { Money } from "@/lib/money";

/**
 * Products, delivery and total of ONE order in ONE currency. The figures are the server's quote; before the quote answers only the products' estimate is shown and
 * no total is claimed. `fee`: a Money = the delivery fee; null = pickup (no delivery line); "pending" = delivery chosen, fee not known yet.
 */
export function OrderSummary({ subtotal, fee, total, className }: { subtotal: Money; fee: Money | null | "pending"; total: Money | null; className?: string }) {
  const t = useT();
  const row = "flex items-baseline justify-between gap-4";
  return (
    <dl className={`text-label space-y-1.5 font-normal ${className ?? ""}`}>
      <div className={row}><dt className="text-ink-soft">{t("reserve.summary.subtotal")}</dt><dd><MoneyText value={subtotal} /></dd></div>
      {fee !== null && (
        <div className={row}><dt className="text-ink-soft">{t("reserve.summary.deliveryFee")}</dt><dd>{fee === "pending" ? <span className="text-ink-muted">{t("reserve.summary.feePending")}</span> : <MoneyText value={fee} />}</dd></div>
      )}
      <div className={`${row} border-t border-line pt-2.5`} data-testid="order-total">
        <dt className="font-semibold">{t("reserve.summary.total")}</dt>
        <dd className="text-figure text-2xl">{total ? <MoneyText value={total} /> : <span className="text-label font-normal text-ink-muted">{t("reserve.summary.totalPending")}</span>}</dd>
      </div>
    </dl>
  );
}
