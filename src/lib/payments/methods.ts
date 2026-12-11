import type { FulfillmentMethod } from "../delivery/types";

/**
 * The ways to pay an order. Which of them exist is the SERVER's answer (`payment-options`, `checkout-quote`): a method the server did not list is never shown.
 * Cash on delivery (paid to the courier) and cash at pickup (paid at the counter) are different methods.
 */
export const CHECKOUT_METHODS = ["STRIPE_CHECKOUT", "MONCASH", "NATCASH", "CASH_ON_DELIVERY", "CASH_AT_PICKUP"] as const;
export type CheckoutMethod = (typeof CHECKOUT_METHODS)[number];

/** Cash handed over when the order is received or collected: ordering with it asks for no payment now. The others are paid online. */
export const isPayLater = (method: string | null | undefined): method is "CASH_ON_DELIVERY" | "CASH_AT_PICKUP" => method === "CASH_ON_DELIVERY" || method === "CASH_AT_PICKUP";

/** The offered methods as the customer chooses between them, online first; a way the store does not offer is left out. */
export function byPaymentTiming(methods: readonly CheckoutMethod[]): { timing: "online" | "later"; methods: CheckoutMethod[] }[] {
  return (["online", "later"] as const)
    .map((timing) => ({ timing, methods: methods.filter((m) => isPayLater(m) === (timing === "later")) }))
    .filter((group) => group.methods.length > 0);
}

export const isCheckoutMethod = (value: string | null | undefined): value is CheckoutMethod => !!value && (CHECKOUT_METHODS as readonly string[]).includes(value);

/** The server's list in a stable display order, without names this client does not know and without methods that cannot apply to the fulfillment. */
export function offeredMethods(names: readonly string[] | null | undefined, fulfillment: FulfillmentMethod): CheckoutMethod[] {
  const present = new Set(names ?? []);
  const impossible: CheckoutMethod = fulfillment === "delivery" ? "CASH_AT_PICKUP" : "CASH_ON_DELIVERY";
  return CHECKOUT_METHODS.filter((m) => present.has(m) && m !== impossible);
}

/** The customer's choice, kept only while still offered. With a single method there is nothing to choose, so it is selected; otherwise the customer must pick. */
export function selectedMethod(choice: CheckoutMethod | null, offered: readonly CheckoutMethod[]): CheckoutMethod | null {
  if (choice && offered.includes(choice)) return choice;
  return offered.length === 1 ? offered[0] : null;
}

/** The body field of `POST /reservations`. Paying cash at the store is what the server assumes when the field is absent. */
export function orderPaymentField(method: CheckoutMethod): { paymentMethod?: Exclude<CheckoutMethod, "CASH_AT_PICKUP"> } {
  return method === "CASH_AT_PICKUP" ? {} : { paymentMethod: method };
}

/** Message key of a method's name. */
export const methodLabelKey = (method: CheckoutMethod) => `paymentMethod.${method.toLowerCase() as Lowercase<CheckoutMethod>}` as const;
