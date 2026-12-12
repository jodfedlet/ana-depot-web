/**
 * Wire shapes of the Ana Dépôt API as documented in `ana-depot-api/docs/api.md` ("what is implemented"). Only fields the storefront
 * reads are listed. Money is ALWAYS a decimal string next to an explicit currency; localized text is `{ fr, ht }` where either side may be missing.
 * These types describe what arrives over HTTP — screens use the view types in `catalog-types.ts` and `reservations/customer-view.ts`
 * (see `map-catalog.ts` / `map-reservation.ts`), never these.
 */

export interface LTextDto { fr?: string | null; ht?: string | null }

export interface PageDto<T> { items: T[]; page: number; size: number; totalItems: number; totalPages: number }

export interface OptionDto { id: string; code: string; label: LTextDto; displayOrder: number }
export interface AttributeDto {
  id: string;
  key: string;
  label: LTextDto;
  type: "CHOICE" | "TEXT" | "NUMBER";
  unit: string | null;
  required: boolean;
  filterable: boolean;
  variantAxis: boolean;
  displayOrder: number;
  options: OptionDto[];
}
export interface CategoryDto {
  id: string;
  slug: string;
  name: LTextDto;
  description: LTextDto;
  imageUrl: string | null;
  displayOrder: number;
  productCount: number;
  /** Empty in the list, filled in the detail. */
  attributes: AttributeDto[];
}

export interface WholesaleTierDto { minQuantity: number; unitPrice: string }
export interface PriceDto {
  currency: string;
  retailPrice: string;
  salePrice: string | null;
  minOrderQuantity: number | null;
  wholesaleEnabled: boolean;
  wholesaleTiers: WholesaleTierDto[];
}
export type AvailabilityDto = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "UNTRACKED_AVAILABLE";
export interface VariantDto {
  id: string;
  sku: string | null;
  axisValues: Record<string, string>;
  retailPrices: { currency: string; retailPrice: string }[];
  availability: AvailabilityDto;
}
export interface ProductImageDto { id: string; url: string; alt: LTextDto; position: number }
export interface ProductAttributeValueDto { attributeId: string; optionId: string | null; text: string | null; number: number | string | null }
export interface ProductDto {
  id: string;
  sku: string | null;
  slug: string;
  categoryId: string;
  categorySlug: string;
  name: LTextDto;
  description: LTextDto;
  brand: string | null;
  sellingUnit: string;
  unitNote: LTextDto;
  prices: PriceDto[];
  variants: VariantDto[];
  images: ProductImageDto[];
  attributes: ProductAttributeValueDto[];
  availability: AvailabilityDto;
  createdAt: string;
}

export interface PickupHoursDto { day: number; open: boolean; from: string; to: string }
export interface PickupLocationDto {
  storeName?: string; addressLine?: string; city?: string; region?: string; country?: string; postalCode?: string | null;
  phone?: string; email?: string | null; additionalLocationInfo?: LTextDto; schedule?: PickupHoursDto[]; closureInfo?: LTextDto;
}
export interface PickupInstructionsDto { general?: LTextDto; contact?: LTextDto; accepted?: LTextDto; ready?: LTextDto; policy?: LTextDto }
export interface PickupDto {
  status: "available" | "disabled" | "not_configured";
  unavailableMessage: LTextDto | null;
  location: PickupLocationDto | null;
  instructions: PickupInstructionsDto | null;
  /** True when the hours are the built-in proposal, not hours the store saved. */
  openingHoursAreDefault?: boolean;
}

export type ReservationStatusDto = "PENDING_REVIEW" | "CONFIRMED" | "PREPARING" | "REJECTED" | "READY_FOR_PICKUP" | "COLLECTED" | "CANCELLED" | "EXPIRED";
export type ReservationEventTypeDto = "SUBMITTED" | "ACCEPTED" | "PREPARING" | "REJECTED" | "READY_FOR_PICKUP" | "OUT_FOR_DELIVERY" | "DELIVERY_FAILED" | "COLLECTED" | "CANCELLED" | "EXPIRED" | "NOTE";
export interface ReservationLineDto {
  productId: string;
  variantId: string | null;
  name: string;
  sku: string;
  variantLabel: string | null;
  unit: string;
  quantity: number;
  currency: string;
  unitPrice: string;
  pricingKind: "RETAIL" | "SALE" | "WHOLESALE";
  tierMinQuantity: number | null;
  lineTotal: string;
}
export interface ReservationViewDto {
  id: string;
  reference: string;
  status: ReservationStatusDto;
  paymentStatus: "UNPAID" | "PARTIAL" | "PAID";
  locale: string;
  createdAt: string;
  readyAt: string | null;
  expiresAt: string | null;
  contact: { firstName: string; lastName: string; dialCode: string; phone: string; email: string | null };
  lines: ReservationLineDto[];
  totals: { currency: string; amount: string }[];
  balances: { currency: string; total: string; paid: string; due: string }[];
  pickup: { location: PickupLocationDto | null; instructions: PickupInstructionsDto | null; capturedAt: string; origin: string } | null;
  canCancel: boolean;
  events: { type: ReservationEventTypeDto; at: string; note: string | null; rejectReason: string | null; cancelledBy: "CUSTOMER" | "STORE" | null }[];
  /** The payments received so far (absent on a freshly created reservation and on list pages). */
  payments?: { currency: string; amount: string; method: string; receivedAt: string; reversed: boolean }[];
  /** How the order reaches the customer and how it is paid (absent on an older API). */
  fulfillment?: { method: "PICKUP" | "DELIVERY"; status: string; delivery: ReservationDeliveryDto | null };
  paymentMethod?: string | null;
  itemsSubtotal?: { currency: string; amount: string }[];
  canPayOnline?: boolean;
  canChangePayment?: boolean;
}

export interface ReservationDeliveryDto {
  zoneName: string; currency: string; fee: string; department: string | null; commune: string; locality: string | null; street: string; directions: string | null;
  minDays: number | null; maxDays: number | null; dispatchedAt: string | null;
  /** The structured address (absent on an older API, which only had the flat fields above). */
  address?: DeliveryAddressDto;
}

/** An order's address as recorded: ISO country; Haiti = dataset identifiers + names; elsewhere = region/city/district/postal code. */
export interface DeliveryAddressDto {
  country: string;
  departmentId: string | null; departmentName: string | null; communeId: string | null; communeName: string | null; sectionId: string | null; sectionName: string | null;
  locality: string | null; region: string | null; city: string | null; district: string | null; postalCode: string | null;
  street: string | null; addressLine2: string | null; landmark: string | null; directions: string | null; phone: string | null;
}

/** `GET /store/geo/haiti`: departments → communes → communal sections of the dataset the API ships. */
export interface HaitiDivisionsDto {
  country: string;
  source: { name: string; url: string; license: string; attribution: string; revision: string; retrieved: string };
  departments: { id: string; name: string; communes: { id: string; name: string; sections: { id: string; name: string }[] }[] }[];
}

export interface DeliveryZoneDto {
  name: string;
  paused: boolean;
  areas: { department: string; communeId?: string | null; commune: string | null; locality: string | null }[];
  rates: { currency: string; fee: string; minimumOrder: string | null }[];
  minDays: number | null;
  maxDays: number | null;
  deliveryDays: string[];
  notes: { fr?: string; ht?: string; en?: string };
}
/** `GET /store/delivery`. */
export interface DeliveryDto { enabled: boolean; zones: DeliveryZoneDto[] }
/** `POST /store/checkout-quote`. */
export interface CheckoutQuoteDto {
  currency: string;
  lines: { productId: string; variantId: string | null; quantity: number; unitPrice: string; pricingKind: string; lineTotal: string }[];
  subtotal: string;
  delivery: { status: string; zoneName: string | null; fee: string | null; minimumOrder: string | null; minDays: number | null; maxDays: number | null } | null;
  total: string | null;
  paymentMethods: string[];
  pickupAvailable: boolean;
}

/** `staff` is true only for a session that may use the administration; `mfaRequired`: an active team member whose session still needs a second factor. */
export interface MeDto { userId: string; email: string | null; emailVerified: boolean; staff: boolean; mfaRequired?: boolean; mfaRecovered?: boolean; role?: string | null; roles?: string[]; permissions: string[]; customerProfileId: string | null; accountStatus?: "ACTIVE" | "SUSPENDED"; profile?: unknown; preferences?: unknown; capabilities?: string[] }
/** `PUT /api/v1/me/preferences`: the preferences as the API stored them. */
export interface PreferencesDto { currency: string | null; locale: string | null }
export interface ProfileDto { id: string | null; firstName: string | null; lastName: string | null; dialCode: string | null; phone: string | null; email: string | null }
