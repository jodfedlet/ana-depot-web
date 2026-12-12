import { describe, expect, it } from "vitest";
import { minorToDecimal } from "./decimal";
import { reservationView } from "./fixtures";
import type { CheckoutQuoteDto, ReservationViewDto } from "./dto";
import { toCheckoutQuote, toDeliveryInfo } from "./map-checkout";
import { toCustomerReservation } from "./map-reservation";
import { statusLabelKey } from "../reservations/stage";
import { dayRange, placeSuggestions } from "../delivery/places";

const quote: CheckoutQuoteDto = {
  currency: "HTG", subtotal: "1000.00", total: "1250.00", pickupAvailable: true, paymentMethods: ["CASH_ON_DELIVERY", "SOMETHING_NEW"],
  lines: [{ productId: "p1", variantId: null, quantity: 2, unitPrice: "500.00", pricingKind: "RETAIL", lineTotal: "1000.00" }],
  delivery: { status: "AVAILABLE", zoneName: "Delmas", fee: "250.00", minimumOrder: null, minDays: 1, maxDays: 2 },
};

const delivery: ReservationViewDto = {
  ...reservationView,
  fulfillment: { method: "DELIVERY", status: "OUT_FOR_DELIVERY", delivery: { zoneName: "Delmas", currency: "HTG", fee: "250.00", department: "OUEST", commune: "Delmas", locality: null, street: "Rue 3, n° 4", directions: null, minDays: 1, maxDays: 2, dispatchedAt: "2026-11-17T10:00:00Z" } },
  paymentMethod: "CASH_ON_DELIVERY",
  itemsSubtotal: [{ currency: "HTG", amount: "150000.00" }],
  canPayOnline: false,
  canChangePayment: false,
};

describe("checkout quote (MOCKED contract fixtures)", () => {
  it("shows the server's fee and total, and only methods this client knows", () => {
    expect(toCheckoutQuote(quote)).toMatchObject({ subtotal: { amount: 100000, currency: "HTG" }, total: { amount: 125000, currency: "HTG" }, delivery: { status: "AVAILABLE", fee: { amount: 25000, currency: "HTG" } }, paymentMethods: ["CASH_ON_DELIVERY"] });
  });
  it("has no total when the address cannot be served", () => {
    const q = toCheckoutQuote({ ...quote, total: null, delivery: { status: "OUTSIDE_AREA", zoneName: null, fee: null, minimumOrder: null, minDays: null, maxDays: null } })!;
    expect(q.total).toBeNull();
    expect(q.delivery).toMatchObject({ status: "OUTSIDE_AREA", fee: undefined });
  });
  it("refuses figures it cannot read instead of guessing", () => {
    expect(toCheckoutQuote({ ...quote, total: "??" })).toBeNull();
    expect(toCheckoutQuote({ ...quote, delivery: { ...quote.delivery!, fee: null } })).toBeNull();
    expect(toCheckoutQuote({ ...quote, delivery: { ...quote.delivery!, status: "MAYBE" } })).toBeNull();
  });
  it("sends back the shown fee as the same decimal", () => {
    expect(minorToDecimal(25000, "HTG")).toBe("250.00");
    expect(minorToDecimal(5, "USD")).toBe("0.05");
    expect(minorToDecimal(0, "USD")).toBe("0.00");
  });
});

describe("delivery zones", () => {
  const info = toDeliveryInfo({ enabled: true, zones: [{ name: "Delmas", paused: false, areas: [{ department: "OUEST", commune: "Delmas", locality: "Delmas 33" }, { department: "NOWHERE", commune: null, locality: null }], rates: [{ currency: "HTG", fee: "250.00", minimumOrder: null }, { currency: "USD", fee: "x", minimumOrder: null }], minDays: 1, maxDays: 2, deliveryDays: ["MONDAY", "HOLIDAY"], notes: { fr: "Le matin" } }] });
  it("leaves out what it cannot read", () => {
    expect(info.zones[0].areas).toHaveLength(1);
    expect(info.zones[0].rates.map((r) => r.currency)).toEqual(["HTG"]);
    expect(info.zones[0].deliveryDays).toEqual(["MONDAY"]);
  });
  it("suggests the places the zones name", () => {
    expect(placeSuggestions(info.zones, "OUEST", "delmas")).toEqual({ communes: ["Delmas"], localities: ["Delmas 33"] });
    expect(placeSuggestions(info.zones, "NORD", "")).toEqual({ communes: [], localities: [] });
    expect([dayRange(1, 2), dayRange(2, 2), dayRange(undefined, 3), dayRange()]).toEqual(["1–2", "2", "3", ""]);
  });
});

describe("the order part of a customer reservation", () => {
  const v = toCustomerReservation(delivery)!;
  it("maps delivery, payment method and the products' subtotal from the server", () => {
    expect(v.order).toMatchObject({ method: "delivery", status: "out_for_delivery", paymentMethod: "CASH_ON_DELIVERY", itemsSubtotal: [{ amount: 15000000, currency: "HTG" }], delivery: { zoneName: "Delmas", fee: { amount: 25000, currency: "HTG" }, address: { street: "Rue 3, n° 4" } }, canPayOnline: false });
  });
  it("adds only `order` to the customer view, and nothing internal", () => {
    expect(Object.keys(v).sort()).toEqual(["balances", "canCancel", "createdAt", "customer", "events", "expiresAt", "id", "lines", "locale", "order", "payment", "payments", "pickup", "readyAt", "reference", "status", "totals"]);
    expect(JSON.stringify(v)).not.toMatch(/internal|staff|ledger|userId|customerId/i);
  });
  it("refuses a delivery order it cannot show truthfully", () => {
    expect(toCustomerReservation({ ...delivery, fulfillment: { ...delivery.fulfillment!, status: "LOST" } })).toBeNull();
    expect(toCustomerReservation({ ...delivery, fulfillment: { method: "DELIVERY", status: "NOT_STARTED", delivery: null } })).toBeNull();
  });
  it("words the stages of a delivery as a delivery", () => {
    expect(statusLabelKey("ready_for_pickup", v.order)).toBe("fulfillmentStatus.out_for_delivery");
    expect(statusLabelKey("ready_for_pickup", { method: "delivery", status: "ready_for_dispatch" })).toBe("fulfillmentStatus.ready_for_dispatch");
    expect(statusLabelKey("collected", v.order)).toBe("fulfillmentStatus.delivered");
    expect(statusLabelKey("ready_for_pickup", { method: "pickup", status: "ready_for_pickup" })).toBe("status.ready_for_pickup");
    expect(statusLabelKey("collected")).toBe("status.collected");
  });
});
