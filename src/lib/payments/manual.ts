/** MonCash and NatCash, paid in the provider's own application. The store never charges them. */
export const MANUAL_METHODS = ["MONCASH", "NATCASH"] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number];

/** What the customer chooses at checkout. Pay later is the reservation-only path and sends no payment method. */
export type CheckoutChoice = "PAY_LATER" | ManualMethod;

export const MANUAL_STATUSES = ["NOT_REQUIRED", "AWAITING_PAYMENT", "RECEIPT_SUBMITTED", "UNDER_REVIEW", "CONFIRMED", "REJECTED", "RESUBMISSION_REQUIRED", "CANCELLED"] as const;
export type ManualStatus = (typeof MANUAL_STATUSES)[number];

const METHOD_SET = new Set<string>(MANUAL_METHODS);

/** Methods the backend currently offers, in a stable order. Unknown names are dropped. Closed pickup offers nothing. */
export function offeredManualMethods(names: readonly string[] | null | undefined, pickupOpen: boolean | null): ManualMethod[] {
  if (pickupOpen === false) return [];
  const present = new Set(names ?? []);
  return MANUAL_METHODS.filter((m) => present.has(m));
}

export function isManualMethod(value: string | null | undefined): value is ManualMethod {
  return !!value && METHOD_SET.has(value);
}

/** The body field for `POST /reservations`. Pay later omits it: the server treats absence as reservation only. */
export function paymentMethodField(choice: CheckoutChoice): { paymentMethod: ManualMethod } | Record<string, never> {
  return choice === "PAY_LATER" ? {} : { paymentMethod: choice };
}

/** A choice that is no longer offered falls back to pay later, so a stale radio cannot be submitted. */
export function keepOfferedChoice(choice: CheckoutChoice, offered: readonly ManualMethod[]): CheckoutChoice {
  return choice !== "PAY_LATER" && offered.includes(choice) ? choice : "PAY_LATER";
}

export const MAX_REJECTION_REASON = 1000;

/** Staff must write a reason. Blank and over-long reasons are refused before the request. */
export function rejectionReasonError(reason: string): "required" | "too_long" | null {
  const text = reason.trim();
  if (!text) return "required";
  if (text.length > MAX_REJECTION_REASON) return "too_long";
  return null;
}

/** A customer may send a receipt only while the payment is waiting for one and the reservation is still open. The server decides; this only hides the form. */
export function canShowReceiptForm(status: string, canSubmit: boolean): boolean {
  return canSubmit && (status === "AWAITING_PAYMENT" || status === "RESUBMISSION_REQUIRED" || status === "REJECTED");
}
