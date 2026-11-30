"use client";

import { PaymentNotice } from "@/features/reservations/payment-notice";
import { PickupInfo, ReservationStatusBadge } from "@/features/reservations/shared";
import { useT } from "@/i18n/provider";
import type { CustomerReservation } from "@/lib/reservations/customer-view";
import type { ReservationStatus } from "@/lib/reservations/types";

/** Where the reservation stands: plain status, who acts next, pickup snapshot, when to pay, reference. No review deadline. */
export function ReservationStatusPanel({ view }: { view: CustomerReservation }) {
  const t = useT();
  const status = view.status;
  return (
    <section aria-labelledby={`status-${view.reference}`} className="rounded-card border border-line bg-surface p-5 shadow-card">
      <h2 id={`status-${view.reference}`} className="text-h3">{t("statusPanel.title")}</h2>
      <dl className="mt-4 space-y-4">
        <div>
          <dt className="text-caption font-medium text-ink-muted">{t("statusPanel.reference")}</dt>
          <dd className="font-display text-2xl text-ink" translate="no">{view.reference}</dd>
        </div>
        <div>
          <dt className="text-caption font-medium text-ink-muted">{t("statusPanel.now")}</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2">
            <ReservationStatusBadge status={status} />
            <span className="text-label font-normal text-ink">{t(`status.${status}`)}</span>
          </dd>
        </div>
        <div>
          <dt className="text-caption font-medium text-ink-muted">{t("statusPanel.next")}</dt>
          <dd className="text-label mt-1 font-normal text-ink-soft">{t(`statusPanel.nextText.${status as ReservationStatus}`)}</dd>
        </div>
        <div>
          <dt className="text-caption font-medium text-ink-muted">{t("statusPanel.who")}</dt>
          <dd className="text-label mt-1 font-normal text-ink-soft">{t(`statusPanel.whoText.${status as ReservationStatus}`)}</dd>
        </div>
        <div>
          <dt className="text-caption font-medium text-ink-muted">{t("statusPanel.pickup")}</dt>
          <dd className="mt-1">
            {view.pickup ? <PickupInfo location={view.pickup.location} instructions={view.pickup.instructions} /> : <p className="text-label font-normal text-ink-soft">{t("statusPanel.pickupMissing")}</p>}
          </dd>
        </div>
        <div>
          <dt className="text-caption font-medium text-ink-muted">{t("statusPanel.payment")}</dt>
          <dd className="text-label mt-1 font-normal text-ink-soft">
            {view.payment.status === "paid" ? <p>{t("statusPanel.paymentDone")}</p> : <PaymentNotice />}
          </dd>
        </div>
      </dl>
    </section>
  );
}
