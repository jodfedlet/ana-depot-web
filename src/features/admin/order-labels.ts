import { useT } from "@/i18n/provider";
import { isCheckoutMethod, methodLabelKey } from "@/lib/payments/methods";
import type { FulfillmentMethod, FulfillmentStatus } from "@/lib/delivery/types";
import type { ReservationStatus } from "@/lib/reservations/types";

type Info = { method: FulfillmentMethod; status: FulfillmentStatus } | undefined;

/** What staff should do with an order where it stands. A delivery order is sent and handed over; a pickup order is collected. */
export function useStaffStatusText() {
  const t = useT();
  return (status: ReservationStatus, info: Info) => {
    if (info?.method === "delivery") {
      if (status === "preparing") return t("adminDelivery.order.staff.preparing");
      if (status === "ready_for_pickup") return t(info.status === "out_for_delivery" ? "adminDelivery.order.staff.out_for_delivery" : "adminDelivery.order.staff.ready_for_dispatch");
      if (status === "collected") return t("adminDelivery.order.staff.delivered");
    }
    return t(`admin.staffStatus.${status}`);
  };
}

/** The name of a payment method the API recorded. Nothing recorded reads as "not stated", never as a guess. */
export function usePaymentMethodName() {
  const t = useT();
  return (method: string | null | undefined) => (!method ? t("adminDelivery.order.notChosen") : isCheckoutMethod(method) ? t(methodLabelKey(method)) : t("paymentMethod.other"));
}

/** One name for a status across all orders (filters, counts): "ready" and "completed" cover both pickup and delivery. */
export function useStatusName() {
  const t = useT();
  return (status: ReservationStatus) => (status === "ready_for_pickup" ? t("adminDelivery.order.readyQuick") : status === "collected" ? t("adminDelivery.order.doneQuick") : t(`status.${status}`));
}
