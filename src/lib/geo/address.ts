import { isBlank, isValidPhone } from "../validation";
import { countryName, HAITI } from "./countries";
import { findCommune, findDepartment, type HaitiDivisions } from "./haiti";

/**
 * A delivery address being typed: WHERE the order goes (how it is received and what it costs are the server's answer for this place).
 * Haiti: department → commune → optional communal section, chosen from the dataset by identifier, then the neighbourhood and street.
 * Elsewhere: region, city, district and postal code are typed, only the city being required (countries differ).
 */
export interface AddressDraft {
  country: string;
  departmentId: string;
  communeId: string;
  sectionId: string;
  locality: string;
  region: string;
  city: string;
  district: string;
  postalCode: string;
  street: string;
  addressLine2: string;
  landmark: string;
  directions: string;
  phone: string;
}

export const emptyAddress: AddressDraft = {
  country: "", departmentId: "", communeId: "", sectionId: "", locality: "", region: "", city: "", district: "", postalCode: "",
  street: "", addressLine2: "", landmark: "", directions: "", phone: "",
};

export type AddressField = "country" | "departmentId" | "communeId" | "sectionId" | "locality" | "region" | "city" | "district" | "postalCode" | "street" | "addressLine2" | "landmark" | "directions" | "phone";
export type AddressErrorCode =
  | "country" | "department" | "commune" | "locality" | "city" | "street" | "postalCode" | "phone"
  | "notInDepartment" | "notInCommune" | "required" | "invalid" | "tooLong";
/** Field → message (`address.errors.<code>`). */
export type AddressErrors = Partial<Record<AddressField, AddressErrorCode>>;

export const isHaiti = (a: AddressDraft) => a.country === HAITI;

/** Another country: every place chosen or typed for the previous one is cleared (street, landmark and instructions are kept). */
export const withCountry = (a: AddressDraft, country: string): AddressDraft =>
  a.country === country ? a : { ...a, country, departmentId: "", communeId: "", sectionId: "", locality: "", region: "", city: "", district: "", postalCode: "" };

/** Another department: its commune and section no longer apply. */
export const withDepartment = (a: AddressDraft, departmentId: string): AddressDraft =>
  a.departmentId === departmentId ? a : { ...a, departmentId, communeId: "", sectionId: "" };

/** Another commune: its section no longer applies. */
export const withCommune = (a: AddressDraft, communeId: string): AddressDraft => (a.communeId === communeId ? a : { ...a, communeId, sectionId: "" });

export const withSection = (a: AddressDraft, sectionId: string): AddressDraft => ({ ...a, sectionId });

/** Enough is known to ask the server for the delivery fee. */
export const placeKnown = (a: AddressDraft): boolean => (isHaiti(a) ? a.departmentId !== "" && a.communeId !== "" : a.country !== "" && !isBlank(a.city));

const POSTAL_CODE = /^[A-Za-z0-9](?:[A-Za-z0-9 -]{0,14}[A-Za-z0-9])?$/;

/** The checks the browser can make before asking (the server checks everything again, the dataset relationships included). */
export function addressErrors(a: AddressDraft): AddressErrors {
  const e: AddressErrors = {};
  if (!a.country) e.country = "country";
  else if (isHaiti(a)) {
    if (!a.departmentId) e.departmentId = "department";
    if (!a.communeId) e.communeId = "commune";
    if (isBlank(a.locality)) e.locality = "locality";
  } else {
    if (isBlank(a.city)) e.city = "city";
    if (!isBlank(a.postalCode) && !POSTAL_CODE.test(a.postalCode.trim())) e.postalCode = "postalCode";
  }
  if (isBlank(a.street)) e.street = "street";
  if (!isBlank(a.phone) && !isValidPhone(a.phone)) e.phone = "phone";
  return e;
}

const opt = (s: string) => (isBlank(s) ? undefined : s.trim());

export interface QuoteDestination {
  country: string; departmentId?: string; communeId?: string; sectionId?: string; locality?: string; region?: string; city?: string; district?: string; postalCode?: string;
}

/** What the server needs to price delivery: the place only. */
export function quoteDestination(a: AddressDraft): QuoteDestination {
  return isHaiti(a)
    ? { country: a.country, departmentId: a.departmentId, communeId: a.communeId, sectionId: opt(a.sectionId), locality: opt(a.locality) }
    : { country: a.country, region: opt(a.region), city: opt(a.city), district: opt(a.district), postalCode: opt(a.postalCode) };
}

export type DeliveryAddressRequest = QuoteDestination & { street: string; addressLine2?: string; landmark?: string; directions?: string; phone?: string };

/** The full address sent with the order (identifiers for Haiti; never a Haitian field for another country). */
export function deliveryAddressRequest(a: AddressDraft): DeliveryAddressRequest {
  return {
    ...quoteDestination(a),
    street: a.street.trim(),
    ...(isHaiti(a) ? {} : { addressLine2: opt(a.addressLine2) }),
    landmark: opt(a.landmark),
    directions: opt(a.directions),
    phone: opt(a.phone),
  };
}

const SERVER_FIELDS = new Set<AddressField>(["country", "departmentId", "communeId", "sectionId", "locality", "region", "city", "district", "postalCode", "street", "addressLine2", "landmark", "directions", "phone"]);
const LEGACY: Record<string, AddressField> = { department: "departmentId", commune: "communeId" };

/** The server's field problems (`delivery.communeId: not_in_department`, …) as marks on the inputs. */
export function serverAddressErrors(problems: Record<string, string>): AddressErrors {
  const out: AddressErrors = {};
  for (const [field, code] of Object.entries(problems)) {
    if (!field.startsWith("delivery.")) continue;
    const name = field.slice("delivery.".length);
    const key = (LEGACY[name] ?? name) as AddressField;
    if (!SERVER_FIELDS.has(key)) continue;
    out[key] = code === "not_in_department" ? "notInDepartment" : code === "not_in_commune" ? "notInCommune" : code === "required" ? "required" : code === "too_long" ? "tooLong" : "invalid";
  }
  return out;
}

/** An address to show (the review step, an order's page, the staff order). Names are snapshots: no lookup is needed to display an order. */
export interface AddressView {
  country: string;
  departmentName?: string; communeName?: string; sectionName?: string; locality?: string;
  region?: string; city?: string; district?: string; postalCode?: string;
  street?: string; addressLine2?: string; landmark?: string; directions?: string; phone?: string;
}

/** The draft as it will be recorded, names taken from the dataset the customer chose from. */
export function draftView(a: AddressDraft, divisions: HaitiDivisions | undefined): AddressView {
  const department = findDepartment(divisions, a.departmentId);
  const commune = findCommune(divisions, a.departmentId, a.communeId);
  return {
    country: a.country,
    departmentName: department?.name, communeName: commune?.name, sectionName: commune?.sections.find((s) => s.id === a.sectionId)?.name,
    locality: opt(a.locality), region: opt(a.region), city: opt(a.city), district: opt(a.district), postalCode: opt(a.postalCode),
    street: opt(a.street), addressLine2: opt(a.addressLine2), landmark: opt(a.landmark), directions: opt(a.directions), phone: opt(a.phone),
  };
}

const join = (parts: (string | undefined)[]) => parts.filter((p): p is string => !!p && p.trim() !== "").join(", ");

/** Postal lines, most precise first: street; place (Haiti: locality, section, commune, department; elsewhere: district, city, region, postal code); country. */
export function addressLines(a: AddressView, locale: string): string[] {
  const place = a.country === HAITI
    ? join([a.locality, a.sectionName, a.communeName, a.departmentName])
    : join([a.district, a.city, a.region, a.postalCode]);
  return [join([a.street, a.addressLine2]), place, a.country ? countryName(a.country, locale) : ""].filter((l) => l !== "");
}

/** One line ("Raboteau, Gonaïves, Artibonite") for short mentions. */
export const placeLine = (a: AddressView): string =>
  a.country === HAITI ? join([a.locality, a.communeName, a.departmentName]) : join([a.city, a.region]);
