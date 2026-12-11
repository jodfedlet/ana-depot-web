import { isDepartment, weekdays, type CheckoutQuote, type DeliveryInfo, type DeliveryZoneView, type FulfillmentStatus, type QuoteStatus, type Weekday } from "../delivery/types";
import type { Money } from "../money";
import { isCheckoutMethod } from "../payments/methods";
import type { CustomerOrderInfo } from "../reservations/customer-view";
import { decimalToMinor } from "./decimal";
import type { CheckoutQuoteDto, DeliveryDto, ReservationViewDto } from "./dto";

const money = (value: string | null | undefined, currency: string): Money | null => {
  if (value === null || value === undefined) return null;
  const minor = decimalToMinor(value, currency);
  return minor === null ? null : { amount: minor, currency };
};

/** `GET /store/delivery`. A rate or area that cannot be read is left out: nothing is invented in its place. */
export function toDeliveryInfo(dto: DeliveryDto): DeliveryInfo {
  const zones: DeliveryZoneView[] = (dto.zones ?? []).map((z) => ({
    name: z.name,
    paused: z.paused === true,
    areas: (z.areas ?? []).flatMap((a) => (isDepartment(a.department) ? [{ department: a.department, commune: a.commune ?? undefined, locality: a.locality ?? undefined }] : [])),
    rates: (z.rates ?? []).flatMap((r) => {
      const fee = money(r.fee, r.currency);
      return fee ? [{ currency: r.currency, fee, minimumOrder: money(r.minimumOrder, r.currency) ?? undefined }] : [];
    }),
    minDays: z.minDays ?? undefined,
    maxDays: z.maxDays ?? undefined,
    deliveryDays: (z.deliveryDays ?? []).filter((d): d is Weekday => (weekdays as readonly string[]).includes(d)),
    notes: { fr: z.notes?.fr ?? "", ht: z.notes?.ht ?? "" },
  }));
  return { enabled: dto.enabled === true, zones };
}

const QUOTE: readonly QuoteStatus[] = ["AVAILABLE", "DISABLED", "OUTSIDE_AREA", "ZONE_PAUSED", "CURRENCY_NOT_SERVED", "BELOW_MINIMUM"];

/** `POST /store/checkout-quote`. Returns null when a figure cannot be read: the checkout then shows an error rather than a guessed total. */
export function toCheckoutQuote(dto: CheckoutQuoteDto): CheckoutQuote | null {
  const subtotal = money(dto.subtotal, dto.currency);
  if (!subtotal) return null;
  const lines: CheckoutQuote["lines"] = [];
  for (const l of dto.lines) {
    const unitPrice = money(l.unitPrice, dto.currency);
    const lineTotal = money(l.lineTotal, dto.currency);
    if (!unitPrice || !lineTotal) return null;
    lines.push({ productId: l.productId, variantId: l.variantId ?? undefined, quantity: l.quantity, unitPrice, lineTotal });
  }
  let delivery: CheckoutQuote["delivery"] = null;
  if (dto.delivery) {
    const d = dto.delivery;
    if (!(QUOTE as readonly string[]).includes(d.status)) return null;
    const fee = money(d.fee, dto.currency) ?? undefined;
    if (d.status === "AVAILABLE" && !fee) return null;
    delivery = { status: d.status as QuoteStatus, zoneName: d.zoneName ?? undefined, fee, minimumOrder: money(d.minimumOrder, dto.currency) ?? undefined, minDays: d.minDays ?? undefined, maxDays: d.maxDays ?? undefined };
  }
  const total = dto.total === null || dto.total === undefined ? null : money(dto.total, dto.currency);
  if (dto.total !== null && dto.total !== undefined && !total) return null;
  return { subtotal, lines, delivery, total, paymentMethods: (dto.paymentMethods ?? []).filter(isCheckoutMethod), pickupAvailable: dto.pickupAvailable === true };
}

const FULFILLMENT: Record<string, FulfillmentStatus> = {
  NOT_STARTED: "not_started", PREPARING: "preparing", READY_FOR_PICKUP: "ready_for_pickup", READY_FOR_DISPATCH: "ready_for_dispatch",
  OUT_FOR_DELIVERY: "out_for_delivery", PICKED_UP: "picked_up", DELIVERED: "delivered", CANCELLED: "cancelled",
};

/**
 * The order part of a customer reservation: how it reaches the customer and how it is paid. `undefined` when the answer has none (an older API);
 * `null` when it is there but cannot be shown truthfully.
 */
export function toOrderInfo(dto: ReservationViewDto): CustomerOrderInfo | null | undefined {
  const f = dto.fulfillment;
  if (!f) return undefined;
  const status = FULFILLMENT[f.status];
  if (!status || (f.method !== "PICKUP" && f.method !== "DELIVERY")) return null;
  let delivery: CustomerOrderInfo["delivery"];
  if (f.method === "DELIVERY") {
    const d = f.delivery;
    const fee = d ? money(d.fee, d.currency) : null;
    if (!d || !fee) return null;
    delivery = {
      zoneName: d.zoneName, fee, department: isDepartment(d.department) ? d.department : undefined, commune: d.commune,
      locality: d.locality ?? undefined, street: d.street, directions: d.directions ?? undefined, minDays: d.minDays ?? undefined, maxDays: d.maxDays ?? undefined, dispatchedAt: d.dispatchedAt ?? undefined,
    };
  }
  const itemsSubtotal: Money[] = [];
  for (const a of dto.itemsSubtotal ?? []) {
    const m = money(a.amount, a.currency);
    if (!m) return null;
    itemsSubtotal.push(m);
  }
  return {
    method: f.method === "DELIVERY" ? "delivery" : "pickup",
    status,
    delivery,
    paymentMethod: isCheckoutMethod(dto.paymentMethod) ? dto.paymentMethod : undefined,
    itemsSubtotal,
    canPayOnline: dto.canPayOnline === true,
    canChangePayment: dto.canChangePayment === true,
  };
}
