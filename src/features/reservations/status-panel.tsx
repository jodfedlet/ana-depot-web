import type { ReactNode } from "react";
import { PaymentNotice } from "@/features/reservations/payment-notice";
import { ReservationProgress, ReservationStatusBadge } from "@/features/reservations/shared";
import { useT } from "@/i18n/provider";
import type { CustomerReservation } from "@/lib/reservations/customer-view";
import type { ReservationStatus } from "@/lib/reservations/types";

/**
 * The pickup slip: the reference to show at the counter, where the reservation stands, who acts next and when to pay. No review deadline. The pickup snapshot is shown beside the slip.
 */
export function ReservationStatusPanel({ view, action, track = true }: {
  view: CustomerReservation;
  /** Beside the reference (copy button). */
  action?: ReactNode;
  /** The stage track names the later stages; the confirmation page leaves it out so that nothing there reads as confirmed or ready. */
  track?: boolean;
}) {
  const t = useT();
  const status = view.status;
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
        {track && <ReservationProgress status={status} className="mb-6" />}
        <dl className="grid gap-x-8 gap-y-5 md:grid-cols-3">
          <div>
            <dt className={term}>{t("statusPanel.now")}</dt>
            <dd className="mt-1.5"><ReservationStatusBadge status={status} /></dd>
          </div>
          <div>
            <dt className={term}>{t("statusPanel.next")}</dt>
            <dd className="text-label mt-1.5 font-normal">{t(`statusPanel.nextText.${status as ReservationStatus}`)}</dd>
          </div>
          <div>
            <dt className={term}>{t("statusPanel.who")}</dt>
            <dd className="text-label mt-1.5 font-normal">{t(`statusPanel.whoText.${status as ReservationStatus}`)}</dd>
          </div>
        </dl>
      </div>
      <div aria-hidden className="ticket-tear" />
      <dl className="p-5 sm:p-7 md:max-w-md">
        <div>
          <dt className={term}>{t("statusPanel.payment")}</dt>
          <dd className="text-label mt-1.5 font-normal text-ink-soft">
            {view.payment.status === "paid" ? <p>{t("statusPanel.paymentDone")}</p> : <PaymentNotice />}
          </dd>
        </div>
      </dl>
    </section>
  );
}
