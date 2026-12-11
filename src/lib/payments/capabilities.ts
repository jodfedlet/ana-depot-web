import { offeredManualMethods, type ManualMethod } from "./manual";
import { CHECKOUT_METHODS, type CheckoutMethod } from "./methods";

/**
 * What payment options the customer may be told about. The BACKEND decides (`GET /api/v1/store/payment-options`); nothing here reads a build-time flag or infers anything from the
 * presence of checkout code. Every doubt resolves to the wording that is true whatever the provider does ("pay at pickup"): a card is advertised only when the backend says it is available.
 */
export type OnlineStatus = "available" | "disabled" | "temporarily_unavailable" | "unknown";
/** `both`: card online AND pay at pickup. `pickup`: pay at pickup only (card off, unreachable, unknown or not yet loaded). `closed`: reservations are closed, so nothing can be paid. */
export type PayMode = "both" | "pickup" | "closed";

export interface PaymentOptionsInput {
  online?: { provider?: string; currencies?: string[] } | null;
  onlineStatus?: string;
  atPickup?: { available?: boolean };
  summary?: string;
  /** MonCash / NatCash the store currently offers. Absent on an older API: none. Names only, never a phone number. */
  manualMethods?: string[] | null;
  methods?: { method: string; currencies?: string[] }[];
  fulfillment?: { pickup?: boolean; delivery?: boolean };
}

export interface PaymentCapabilities {
  mode: PayMode;
  online: OnlineStatus;
  /** Currencies the card option really covers (never a guess). */
  currencies: string[];
  /** Null until the backend has answered. */
  pickupOpen: boolean | null;
  /** MonCash / NatCash a customer may choose right now. Empty when unknown, closed, or not configured. */
  manualMethods: ManualMethod[];
  /** True when the store delivers right now. Absent until the backend has said so. */
  deliveryOpen?: boolean;
  /** Every way to pay the store currently offers. Absent until the backend has listed them. */
  methods?: CheckoutMethod[];
}

export const UNKNOWN_CAPABILITIES: PaymentCapabilities = { mode: "pickup", online: "unknown", currencies: [], pickupOpen: null, manualMethods: [] };

const ONLINE: Record<string, OnlineStatus> = { AVAILABLE: "available", DISABLED: "disabled", TEMPORARILY_UNAVAILABLE: "temporarily_unavailable" };

export function toCapabilities(dto: PaymentOptionsInput | null | undefined): PaymentCapabilities {
  if (!dto) return UNKNOWN_CAPABILITIES;
  const currencies = dto.online?.currencies ?? [];
  // an older API that does not send `onlineStatus`: the presence of `online` is its only signal
  const online: OnlineStatus = dto.onlineStatus !== undefined ? (ONLINE[dto.onlineStatus] ?? "unknown") : currencies.length > 0 ? "available" : "disabled";
  const pickupOpen = dto.atPickup?.available ?? (dto.summary === undefined ? null : dto.summary !== "NONE");
  const cardOffered = online === "available" && currencies.length > 0;
  const deliveryOpen = dto.fulfillment?.delivery;
  // nothing can be ordered only when neither way of receiving an order is open
  const mode: PayMode = dto.summary === "NONE" || (pickupOpen === false && deliveryOpen !== true) ? "closed" : cardOffered ? "both" : "pickup";
  const listed = dto.methods && new Set(dto.methods.map((m) => m.method));
  return {
    mode, online, currencies: cardOffered ? currencies : [], pickupOpen,
    manualMethods: mode === "closed" ? [] : offeredManualMethods(dto.manualMethods, deliveryOpen === true ? true : pickupOpen),
    ...(deliveryOpen === undefined ? {} : { deliveryOpen }),
    ...(listed ? { methods: mode === "closed" ? [] : CHECKOUT_METHODS.filter((m) => listed.has(m)) } : {}),
  };
}
