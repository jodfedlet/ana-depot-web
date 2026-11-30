import { describe, expect, it } from "vitest";
import { alertHref } from "./alerts";

describe("alertHref", () => {
  it("opens the payment for payment alerts and the reservation for the others", () => {
    expect(alertHref({ type: "RECEIPT_SUBMITTED", reference: "ANA-ABC", manualPaymentId: "p1" })).toBe("/admin/manual-payments/p1");
    expect(alertHref({ type: "PAYMENT_NEEDS_ATTENTION", reference: "ANA-ABC", manualPaymentId: "p1" })).toBe("/admin/manual-payments/p1");
    expect(alertHref({ type: "RESERVATION_NEW", reference: "ANA-ABC", manualPaymentId: null })).toBe("/admin/reservations/ANA-ABC");
    expect(alertHref({ type: "RESERVATION_CANCELLED_BY_CUSTOMER", reference: "ANA-ABC", manualPaymentId: "p1" })).toBe("/admin/reservations/ANA-ABC");
  });
  it("offers no link when there is nothing to open", () => {
    expect(alertHref({ type: "RESERVATION_NEW", reference: null, manualPaymentId: null })).toBeNull();
  });
});
