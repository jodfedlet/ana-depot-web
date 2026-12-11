import { Store } from "lucide-react";
import { Link } from "@/components/navigation/link";
import { useLText, useT } from "@/i18n/provider";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { cn } from "@/lib/cn";

/**
 * Whether the store can receive an order right now: it needs an open way to receive it (pickup or delivery) AND at least one way to pay, online or on receipt. The
 * BACKEND decides and refuses the order otherwise, so the shop says it BEFORE someone fills in a form. While nothing is known (loading, failure) nothing is claimed.
 */
export function useOrdering(): { closed: boolean; message: string } {
  const t = useT();
  const lt = useLText();
  const { view } = usePickupView();
  const { mode, pickupOpen, deliveryOpen, loading, methods } = usePaymentCapabilities();
  const noWayToReceive = deliveryOpen !== true && (mode === "closed" || pickupOpen === false || (view !== undefined && view.status !== "available"));
  const noWayToPay = methods?.length === 0; // the server listed the methods and there is none: online ones being down is not enough, cash would still be listed
  const closed = !loading && (noWayToReceive || noWayToPay);
  const ownWords = view?.status === "disabled" ? lt(view.message) : "";
  return { closed, message: ownWords || t("product.closedText") };
}

export function OrderingClosedNotice({ className }: { className?: string }) {
  const t = useT();
  const { closed, message } = useOrdering();
  if (!closed) return null;
  return (
    <div role="status" data-testid="ordering-closed" className={cn("flex gap-3 border-l-3 border-warning-fg bg-warning-bg p-4 text-ink", className)}>
      <Store aria-hidden className="mt-0.5 size-5 shrink-0 text-warning-fg" />
      <div className="min-w-0">
        <p className="text-label font-semibold">{t("product.closedTitle")}</p>
        <p className="text-label mt-1 font-normal text-ink-soft">{message}</p>
        <Link href="/info/contact" className="text-label mt-1 inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">{t("product.closedContact")}</Link>
      </div>
    </div>
  );
}
