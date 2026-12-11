import { useT } from "@/i18n/provider";
import { useFormat } from "@/i18n/format";
import { dayRange } from "@/lib/delivery/places";
import { departmentNames } from "@/lib/delivery/types";
import type { CustomerReservation } from "@/lib/reservations/customer-view";
import { PickupInfoFor } from "./shared";

/** Where the order goes: the delivery address as it was ordered, or the pickup information promised then. */
export function Receiving({ view }: { view: CustomerReservation }) {
  const t = useT();
  const fmt = useFormat();
  const delivery = view.order?.delivery;
  if (!delivery) return <PickupInfoFor view={view} />;
  const days = dayRange(delivery.minDays, delivery.maxDays);
  return (
    <div className="text-label space-y-1 font-normal" data-testid="delivery-address">
      <p className="font-semibold">{view.customer.name} · {view.customer.phone}</p>
      <p>{delivery.street}</p>
      <p className="text-ink-soft">{[delivery.locality, delivery.commune, delivery.department && departmentNames[delivery.department]].filter(Boolean).join(", ")}</p>
      {delivery.directions && <p className="text-caption text-ink-soft">{delivery.directions}</p>}
      <p className="text-caption pt-2 text-ink-muted">{t("reserve.fulfillment.available", { zone: delivery.zoneName })}</p>
      {delivery.dispatchedAt
        ? <p className="text-caption text-ink-soft">{t("track.detail.dispatchedOn", { date: fmt.date(delivery.dispatchedAt) })}</p>
        : days && <p className="text-caption text-ink-soft">{t("reserve.fulfillment.eta", { days })}</p>}
    </div>
  );
}

export const receivingTitleKey = (view: CustomerReservation) => (view.order?.method === "delivery" ? "track.detail.deliveryTitle" : "pickup.title") as "track.detail.deliveryTitle" | "pickup.title";
