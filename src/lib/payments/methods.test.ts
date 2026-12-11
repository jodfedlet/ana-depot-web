import { describe, expect, it } from "vitest";
import { toCapabilities } from "./capabilities";
import { byPaymentTiming, methodLabelKey, offeredMethods, orderPaymentField, selectedMethod } from "./methods";

describe("checkout payment methods: only what the server lists", () => {
  it("shows nothing the server did not list, and drops unknown names", () => {
    expect(offeredMethods(["CASH_AT_PICKUP", "BITCOIN"], "pickup")).toEqual(["CASH_AT_PICKUP"]);
    expect(offeredMethods(undefined, "pickup")).toEqual([]);
    expect(offeredMethods([], "delivery")).toEqual([]);
  });
  it("keeps cash on delivery and cash at pickup apart", () => {
    const all = ["CASH_AT_PICKUP", "CASH_ON_DELIVERY", "STRIPE_CHECKOUT", "MONCASH"];
    expect(offeredMethods(all, "pickup")).toEqual(["STRIPE_CHECKOUT", "MONCASH", "CASH_AT_PICKUP"]);
    expect(offeredMethods(all, "delivery")).toEqual(["STRIPE_CHECKOUT", "MONCASH", "CASH_ON_DELIVERY"]);
  });
  it("never keeps a choice that is no longer offered, and preselects only when there is nothing to choose", () => {
    expect(selectedMethod("STRIPE_CHECKOUT", ["MONCASH", "CASH_AT_PICKUP"])).toBeNull();
    expect(selectedMethod("MONCASH", ["MONCASH", "CASH_AT_PICKUP"])).toBe("MONCASH");
    expect(selectedMethod(null, ["CASH_ON_DELIVERY"])).toBe("CASH_ON_DELIVERY");
  });
  it("sends cash at pickup by sending nothing", () => {
    expect(orderPaymentField("CASH_AT_PICKUP")).toEqual({});
    expect(orderPaymentField("CASH_ON_DELIVERY")).toEqual({ paymentMethod: "CASH_ON_DELIVERY" });
    expect(methodLabelKey("STRIPE_CHECKOUT")).toBe("paymentMethod.stripe_checkout");
  });
});

describe("payment capabilities with home delivery", () => {
  const base = { online: null, onlineStatus: "DISABLED", atPickup: { available: false }, summary: "BOTH" };
  it("stays open when pickup is closed but the store delivers", () => {
    const c = toCapabilities({ ...base, manualMethods: ["MONCASH"], fulfillment: { pickup: false, delivery: true }, methods: [{ method: "MONCASH" }, { method: "CASH_ON_DELIVERY" }] });
    expect(c).toMatchObject({ mode: "pickup", pickupOpen: false, deliveryOpen: true, manualMethods: ["MONCASH"], methods: ["MONCASH", "CASH_ON_DELIVERY"] });
  });
  it("is closed, and lists nothing, when neither way of receiving is open", () => {
    expect(toCapabilities({ ...base, summary: "NONE", fulfillment: { pickup: false, delivery: false }, methods: [{ method: "MONCASH" }] })).toMatchObject({ mode: "closed", deliveryOpen: false, methods: [] });
  });
});

describe("paying online and paying later are two choices side by side", () => {
  it("groups what the server offers, online first, and keeps both", () => {
    expect(byPaymentTiming(["STRIPE_CHECKOUT", "MONCASH", "CASH_AT_PICKUP"])).toEqual([
      { timing: "online", methods: ["STRIPE_CHECKOUT", "MONCASH"] },
      { timing: "later", methods: ["CASH_AT_PICKUP"] },
    ]);
  });
  it("shows only the way that exists, and nothing when there is none", () => {
    expect(byPaymentTiming(["CASH_ON_DELIVERY"])).toEqual([{ timing: "later", methods: ["CASH_ON_DELIVERY"] }]);
    expect(byPaymentTiming(["NATCASH"])).toEqual([{ timing: "online", methods: ["NATCASH"] }]);
    expect(byPaymentTiming([])).toEqual([]);
  });
});
