import { describe, expect, it } from "vitest";
import { UNKNOWN_CAPABILITIES, toCapabilities } from "./capabilities";

const both = { online: { provider: "STRIPE", currencies: ["USD"] }, onlineStatus: "AVAILABLE", atPickup: { available: true }, summary: "BOTH" };

describe("toCapabilities: what the customer may be told, decided by the backend's answer", () => {
  it("Stripe available and pay-at-pickup open -> both, with the currencies the account really covers", () => {
    expect(toCapabilities(both)).toEqual({ mode: "both", online: "available", currencies: ["USD"], pickupOpen: true, manualMethods: [] });
  });
  it("Stripe disabled -> pay at pickup only, nothing online is advertised", () => {
    expect(toCapabilities({ online: null, onlineStatus: "DISABLED", atPickup: { available: true }, summary: "PICKUP_ONLY" })).toEqual({ mode: "pickup", online: "disabled", currencies: [], pickupOpen: true, manualMethods: [] });
  });
  it("Stripe temporarily unavailable -> pay at pickup only, and the state is kept so the page can say so", () => {
    const c = toCapabilities({ online: null, onlineStatus: "TEMPORARILY_UNAVAILABLE", atPickup: { available: true }, summary: "PICKUP_ONLY" });
    expect(c).toMatchObject({ mode: "pickup", online: "temporarily_unavailable", currencies: [] });
  });
  it("no payment method available (reservations closed) -> closed, whatever Stripe says", () => {
    expect(toCapabilities({ ...both, atPickup: { available: false }, summary: "NONE" }).mode).toBe("closed");
  });
  // Owner decision 2026-12-11: online ordering, pickup, delivery, online payment and paying on receipt are separate capabilities, never one global switch.
  it("online payment off never closes ordering: pickup stays open and cash at pickup stays offered", () => {
    const c = toCapabilities({ online: null, onlineStatus: "DISABLED", atPickup: { available: true }, summary: "PICKUP_ONLY", methods: [{ method: "CASH_AT_PICKUP" }], fulfillment: { pickup: true, delivery: false } });
    expect(c).toMatchObject({ mode: "pickup", online: "disabled", currencies: [], pickupOpen: true, deliveryOpen: false, methods: ["CASH_AT_PICKUP"] });
  });
  it("delivery off never closes pickup", () => {
    const c = toCapabilities({ ...both, methods: [{ method: "STRIPE_CHECKOUT" }, { method: "CASH_AT_PICKUP" }], fulfillment: { pickup: true, delivery: false } });
    expect(c.mode).toBe("both");
    expect(c).toMatchObject({ pickupOpen: true, deliveryOpen: false, methods: ["STRIPE_CHECKOUT", "CASH_AT_PICKUP"] });
  });
  it("pickup off with delivery on still takes orders, paid as the server lists", () => {
    const c = toCapabilities({ online: null, onlineStatus: "DISABLED", atPickup: { available: false }, summary: "PICKUP_ONLY", methods: [{ method: "CASH_ON_DELIVERY" }], fulfillment: { pickup: false, delivery: true } });
    expect(c).toMatchObject({ mode: "pickup", pickupOpen: false, deliveryOpen: true, methods: ["CASH_ON_DELIVERY"] });
  });
  it("online payment is offered only when the server says it is available", () => {
    expect(toCapabilities({ ...both, methods: [{ method: "STRIPE_CHECKOUT" }, { method: "CASH_AT_PICKUP" }] }).currencies).toEqual(["USD"]);
    expect(toCapabilities({ ...both, onlineStatus: "DISABLED", methods: [{ method: "CASH_AT_PICKUP" }] }).currencies).toEqual([]);
  });
  it("never claims a card because a status says available while no currency is covered", () => {
    expect(toCapabilities({ online: { currencies: [] }, onlineStatus: "AVAILABLE", atPickup: { available: true }, summary: "PICKUP_ONLY" })).toMatchObject({ mode: "pickup", currencies: [] });
  });
  it("an unknown, failed or not-yet-loaded answer falls back to the wording that is true in every case", () => {
    expect(toCapabilities(undefined)).toEqual(UNKNOWN_CAPABILITIES);
    expect(toCapabilities(null).mode).toBe("pickup");
    expect(toCapabilities({ onlineStatus: "SOMETHING_NEW" }).online).toBe("unknown");
  });
  it("offers only the MonCash and NatCash names the backend lists, and none when reservations are closed", () => {
    expect(toCapabilities({ ...both, manualMethods: ["NATCASH", "MONCASH", "CASH"] }).manualMethods).toEqual(["MONCASH", "NATCASH"]);
    expect(toCapabilities({ ...both, manualMethods: ["MONCASH"] }).manualMethods).toEqual(["MONCASH"]);
    expect(toCapabilities({ online: null, onlineStatus: "DISABLED", atPickup: { available: false }, summary: "NONE", manualMethods: ["MONCASH", "NATCASH"] }).manualMethods).toEqual([]);
    expect(toCapabilities({ online: null }).manualMethods).toEqual([]);
  });
  it("an older API without the new fields: the presence of the online option is its only signal", () => {
    expect(toCapabilities({ online: { provider: "STRIPE", currencies: ["USD", "HTG"] } })).toMatchObject({ mode: "both", online: "available", currencies: ["USD", "HTG"] });
    expect(toCapabilities({ online: null })).toMatchObject({ mode: "pickup", online: "disabled" });
  });
});
