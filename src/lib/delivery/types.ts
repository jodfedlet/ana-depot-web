import type { LText } from "../localized";
import type { Money } from "../money";
import type { CheckoutMethod } from "../payments/methods";

/**
 * Home delivery as the screens use it. Zones, fees, minimums and eligibility are the SERVER's (`GET /store/delivery`, `POST /store/checkout-quote`):
 * nothing here decides whether an address is served or what it costs.
 */
export const departments = ["OUEST", "ARTIBONITE", "CENTRE", "GRAND_ANSE", "NIPPES", "NORD", "NORD_EST", "NORD_OUEST", "SUD", "SUD_EST"] as const;
export type Department = (typeof departments)[number];
export const isDepartment = (value: string): value is Department => (departments as readonly string[]).includes(value);

/** Departments are proper names: written the same way in every interface language. */
export const departmentNames: Record<Department, string> = {
  OUEST: "Ouest", ARTIBONITE: "Artibonite", CENTRE: "Centre", GRAND_ANSE: "Grand’Anse", NIPPES: "Nippes", NORD: "Nord", NORD_EST: "Nord-Est", NORD_OUEST: "Nord-Ouest", SUD: "Sud", SUD_EST: "Sud-Est",
};

export const weekdays = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
export type Weekday = (typeof weekdays)[number];

export type FulfillmentMethod = "pickup" | "delivery";
export type FulfillmentStatus = "not_started" | "preparing" | "ready_for_pickup" | "ready_for_dispatch" | "out_for_delivery" | "picked_up" | "delivered" | "cancelled";

export interface CoverageArea { department: Department; commune?: string; locality?: string }
export interface ZoneRateView { currency: string; fee: Money; minimumOrder?: Money }
export interface DeliveryZoneView {
  name: string;
  /** Covered, but not taking orders for now. */
  paused: boolean;
  areas: CoverageArea[];
  rates: ZoneRateView[];
  minDays?: number;
  maxDays?: number;
  deliveryDays: Weekday[];
  notes: LText;
}
export interface DeliveryInfo { enabled: boolean; zones: DeliveryZoneView[] }

export type QuoteStatus = "AVAILABLE" | "DISABLED" | "OUTSIDE_AREA" | "ZONE_PAUSED" | "CURRENCY_NOT_SERVED" | "BELOW_MINIMUM";
export interface DeliveryAnswer { status: QuoteStatus; zoneName?: string; fee?: Money; minimumOrder?: Money; minDays?: number; maxDays?: number }

/** The server's price of a cart for one destination (or pickup). The browser shows these figures and never computes its own. */
export interface CheckoutQuote {
  subtotal: Money;
  lines: { productId: string; variantId?: string; quantity: number; unitPrice: Money; lineTotal: Money }[];
  delivery: DeliveryAnswer | null;
  /** Null when delivery was asked for and cannot be used: there is then no payable total. */
  total: Money | null;
  paymentMethods: CheckoutMethod[];
  pickupAvailable: boolean;
}

/** Where the customer wants the order. `street` is required to order, not to ask the price. */
export interface DeliveryAddress { department: Department; commune: string; locality?: string; street: string; directions?: string }
