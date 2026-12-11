import type { CustomerOrderInfo } from "./customer-view";
import type { ReservationStatus } from "./types";

/**
 * The words for where an order stands. The status is the server's; for a home delivery "ready" means packed (or on the road once the store has sent it) and
 * "collected" means delivered.
 */
export function statusLabelKey(status: ReservationStatus, order?: Pick<CustomerOrderInfo, "method" | "status">) {
  if (order?.method === "delivery") {
    if (status === "ready_for_pickup") return order.status === "out_for_delivery" ? ("fulfillmentStatus.out_for_delivery" as const) : ("fulfillmentStatus.ready_for_dispatch" as const);
    if (status === "collected") return "fulfillmentStatus.delivered" as const;
  }
  return `status.${status}` as const;
}
