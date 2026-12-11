import type { ReactNode } from "react";
import { ReservationProgress, ReservationStatusBadge } from "@/features/reservations/shared";
import { useT } from "@/i18n/provider";
import { departmentNames } from "@/lib/delivery/types";
import type { CustomerReservation } from "@/lib/reservations/customer-view";
import { PaymentState } from "./payment-state";

/** The order slip: the reference to keep, where the order stands, what happens next, how it reaches the customer and where the money is. */
export function ReservationStatusPanel({ view, action }: {
  view: CustomerReservation;
  /** Beside the reference (copy button). */
  action?: ReactNode;
}) {
  const t = useT();
  const status = view.status;
  const delivery = view.order?.delivery;
  const deliveryNext = view.order?.method === "delivery" && status === "ready_for_pickup"
    ? (view.order.status === "out_for_delivery" ? "statusPanel.nextDelivery.out_for_delivery" : "statusPanel.nextDelivery.ready_for_dispatch")
    : view.order?.method === "delivery" && status === "collected" ? "statusPanel.nextDelivery.delivered" : null;
  const term = "text-caption font-semibold text-ink-muted";
  return (
    <section aria-labelledby={`status-${view.reference}`} className="ticket">
      <div className="p-5 sm:p-7">
        <h2 id={`status-${view.reference}`} className="sr-only">{t("statusPanel.title")}</h2>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <dl className="min-w-0">
            <dt className={term}>{t("statusPanel.reference")}</dt>
            <dd className="text-figure mt-1 select-all break-all text-3xl tracking-wide sm:text-[2.75rem]" translate="no">{view.reference}</dd>
          </dl>
          {action}
        </div>
      </div>
      <div aria-hidden className="ticket-tear" />
      <div className="p-5 sm:p-7">
        <ReservationProgress status={status} order={view.order} className="mb-6" />
        <dl className="grid gap-x-8 gap-y-5 md:grid-cols-3">
          <div>
            <dt className={term}>{t("statusPanel.now")}</dt>
            <dd className="mt-1.5"><ReservationStatusBadge status={status} order={view.order} /></dd>
          </div>
          <div>
            <dt className={term}>{t("statusPanel.next")}</dt>
            <dd className="text-label mt-1.5 font-normal">{t(deliveryNext ?? `statusPanel.nextText.${status}`)}</dd>
          </div>
          <div>
            <dt className={term}>{t("statusPanel.receive")}</dt>
            <dd className="text-label mt-1.5 font-normal">
              {delivery
                ? t("statusPanel.byDelivery", { place: [delivery.locality, delivery.commune, delivery.department && departmentNames[delivery.department]].filter(Boolean).join(", ") })
                : t("statusPanel.byPickup")}
            </dd>
          </div>
        </dl>
      </div>
      <div aria-hidden className="ticket-tear" />
      <dl className="p-5 sm:p-7">
        <dt className={term}>{t("statusPanel.payment")}</dt>
        <dd className="text-label mt-1.5 max-w-xl font-normal text-ink-soft" data-testid="payment-state"><PaymentState view={view} /></dd>
      </dl>
    </section>
  );
}
