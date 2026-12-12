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

/** Departments are proper names, written as the administrative dataset writes them, the same in every interface language. */
export const departmentNames: Record<Department, string> = {
  OUEST: "Ouest", ARTIBONITE: "Artibonite", CENTRE: "Centre", GRAND_ANSE: "Grande'Anse", NIPPES: "Nippes", NORD: "Nord", NORD_EST: "Nord-Est", NORD_OUEST: "Nord-Ouest", SUD: "Sud", SUD_EST: "Sud-Est",
};

/** Each department's identifier in the administrative dataset (`GET /store/geo/haiti`); zones still name departments by code. */
export const departmentDatasetIds: Record<Department, string> = {
  OUEST: "HT01", SUD_EST: "HT02", NORD: "HT03", NORD_EST: "HT04", ARTIBONITE: "HT05", CENTRE: "HT06", SUD: "HT07", GRAND_ANSE: "HT08", NORD_OUEST: "HT09", NIPPES: "HT10",
};
export const departmentOfDatasetId = (id: string): Department | undefined => departments.find((d) => departmentDatasetIds[d] === id);

export const weekdays = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
export type Weekday = (typeof weekdays)[number];

export type FulfillmentMethod = "pickup" | "delivery";
export type FulfillmentStatus = "not_started" | "preparing" | "ready_for_pickup" | "ready_for_dispatch" | "out_for_delivery" | "picked_up" | "delivered" | "cancelled";

/** `communeId`: the commune's identifier in the administrative dataset (absent for an area typed before it). */
export interface CoverageArea { department: Department; communeId?: string; commune?: string; locality?: string }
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

