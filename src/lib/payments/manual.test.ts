import { describe, expect, it } from "vitest";
import { canShowReceiptForm, keepOfferedChoice, offeredManualMethods, paymentMethodField, rejectionReasonError } from "./manual";

describe("checkout payment choice", () => {
  it("shows nothing, only MonCash, only NatCash, or both, in a stable order", () => {
    expect(offeredManualMethods(undefined, true)).toEqual([]);
    expect(offeredManualMethods(["MONCASH"], true)).toEqual(["MONCASH"]);
    expect(offeredManualMethods(["NATCASH"], true)).toEqual(["NATCASH"]);
    expect(offeredManualMethods(["NATCASH", "MONCASH", "CASH"], true)).toEqual(["MONCASH", "NATCASH"]);
    expect(offeredManualMethods(["MONCASH", "NATCASH"], false)).toEqual([]);
  });

  it("sends a method only when the customer chose one that is still offered", () => {
    expect(paymentMethodField("PAY_LATER")).toEqual({});
    expect(paymentMethodField("MONCASH")).toEqual({ paymentMethod: "MONCASH" });
    expect(keepOfferedChoice("NATCASH", ["MONCASH"])).toBe("PAY_LATER");
    expect(keepOfferedChoice("MONCASH", ["MONCASH"])).toBe("MONCASH");
  });

  it("requires a rejection reason and hides the receipt form once the payment is confirmed", () => {
    expect(rejectionReasonError("  ")).toBe("required");
    expect(rejectionReasonError("a".repeat(1001))).toBe("too_long");
    expect(rejectionReasonError("Le montant ne correspond pas")).toBeNull();
    expect(canShowReceiptForm("AWAITING_PAYMENT", true)).toBe(true);
    expect(canShowReceiptForm("REJECTED", true)).toBe(true);
    expect(canShowReceiptForm("CONFIRMED", true)).toBe(false);
    expect(canShowReceiptForm("AWAITING_PAYMENT", false)).toBe(false);
  });
});
