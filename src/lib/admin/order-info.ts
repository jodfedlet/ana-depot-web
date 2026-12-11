import type { FulfillmentMethodDto, FulfillmentStatusDto } from "@/lib/api/admin/dto";
import type { FulfillmentMethod, FulfillmentStatus } from "@/lib/delivery/types";

/** How an order is received and where that stands, as the API said it. Absent from an older answer: the screens then read the order status alone. */
export function orderInfo(r: { fulfillmentMethod?: FulfillmentMethodDto; fulfillmentStatus?: FulfillmentStatusDto }): { method: FulfillmentMethod; status: FulfillmentStatus } | undefined {
  if (!r.fulfillmentMethod || !r.fulfillmentStatus) return undefined;
  return { method: r.fulfillmentMethod.toLowerCase() as FulfillmentMethod, status: r.fulfillmentStatus.toLowerCase() as FulfillmentStatus };
}
