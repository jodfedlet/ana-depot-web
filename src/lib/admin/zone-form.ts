import type { AdminZone, ZoneRequest, ZoneStatusDto } from "@/lib/api/admin/dto";
import { isDepartment, weekdays, type Weekday } from "@/lib/delivery/types";
import { SUPPORTED_CURRENCIES } from "@/lib/money";

/**
 * The delivery-zone form: what staff type, the checks that can be made before asking the server, and the request. Whether a place is already taken by another
 * zone, and every price a customer is charged, are the SERVER's rules.
 */
/** `communeId` is the commune chosen from the administrative dataset; `commune` its name (an area typed before the dataset has a name only). Both empty = the whole department. */
export interface AreaRow { department: string; communeId: string; commune: string; locality: string }
export interface RateRow { currency: string; enabled: boolean; fee: string; minimumOrder: string }
export interface ZoneForm {
  name: string;
  status: ZoneStatusDto;
  areas: AreaRow[];
  rates: RateRow[];
  minDays: string;
  maxDays: string;
  deliveryDays: Weekday[];
  notesFr: string;
  notesHt: string;
}
/** Field → error code (`fieldErrors.*`). Rates are keyed by currency (`rates.HTG.fee`), areas by row (`areas[0].commune`). */
export type ZoneErrors = Record<string, string>;

export const emptyArea = (): AreaRow => ({ department: "", communeId: "", commune: "", locality: "" });

const rows = (rates: AdminZone["rates"] = []): RateRow[] =>
  SUPPORTED_CURRENCIES.map((currency) => {
    const rate = rates.find((r) => r.currency === currency);
    return { currency, enabled: !!rate, fee: rate?.fee ?? "", minimumOrder: rate?.minimumOrder ?? "" };
  });

export const emptyZoneForm = (): ZoneForm => ({ name: "", status: "ACTIVE", areas: [emptyArea()], rates: rows(), minDays: "", maxDays: "", deliveryDays: [], notesFr: "", notesHt: "" });

export const zoneToForm = (zone: AdminZone): ZoneForm => ({
  name: zone.name,
  status: zone.status,
  areas: zone.areas.map((a) => ({ department: a.department, communeId: a.communeId ?? "", commune: a.commune ?? "", locality: a.locality ?? "" })),
  rates: rows(zone.rates),
  minDays: zone.minDays == null ? "" : String(zone.minDays),
  maxDays: zone.maxDays == null ? "" : String(zone.maxDays),
  deliveryDays: weekdays.filter((d) => zone.deliveryDays.includes(d)),
  notesFr: zone.notes.fr ?? "",
  notesHt: zone.notes.ht ?? "",
});

const amount = (value: string) => value.trim().replace(",", ".");
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const DAYS = /^\d{1,2}$/;

export function validateZone(form: ZoneForm): ZoneErrors {
  const errors: ZoneErrors = {};
  if (!form.name.trim()) errors.name = "required";
  else if (form.name.trim().length > 80) errors.name = "too_long";
  if (form.areas.length === 0) errors.areas = "required";
  form.areas.forEach((a, i) => {
    if (!isDepartment(a.department)) errors[`areas[${i}].department`] = "required";
    if (a.locality.trim() && !a.communeId && !a.commune.trim()) errors[`areas[${i}].commune`] = "required";
  });
  const enabled = form.rates.filter((r) => r.enabled);
  if (enabled.length === 0) errors.rates = "required";
  for (const r of enabled) {
    if (!amount(r.fee)) errors[`rates.${r.currency}.fee`] = "required";
    else if (!AMOUNT.test(amount(r.fee))) errors[`rates.${r.currency}.fee`] = "invalid";
    if (amount(r.minimumOrder) && !AMOUNT.test(amount(r.minimumOrder))) errors[`rates.${r.currency}.minimumOrder`] = "invalid";
  }
  for (const key of ["minDays", "maxDays"] as const) {
    const v = form[key].trim();
    if (v && (!DAYS.test(v) || Number(v) > 60)) errors[key] = "invalid";
  }
  if (!errors.minDays && !errors.maxDays && form.minDays.trim() && form.maxDays.trim() && Number(form.minDays) > Number(form.maxDays)) errors.maxDays = "invalid";
  return errors;
}

export function zoneRequest(form: ZoneForm, version?: number): ZoneRequest {
  const notes: Record<string, string> = {};
  if (form.notesFr.trim()) notes.fr = form.notesFr.trim();
  if (form.notesHt.trim()) notes.ht = form.notesHt.trim();
  return {
    ...(version === undefined ? {} : { version }),
    name: form.name.trim(),
    status: form.status,
    areas: form.areas.map((a) => ({ department: a.department, ...(a.communeId ? { communeId: a.communeId } : {}), commune: a.commune.trim() || null, locality: a.locality.trim() || null })),
    rates: form.rates.filter((r) => r.enabled).map((r) => ({ currency: r.currency, fee: amount(r.fee), minimumOrder: amount(r.minimumOrder) || null })),
    minDays: form.minDays.trim() ? Number(form.minDays) : null,
    maxDays: form.maxDays.trim() ? Number(form.maxDays) : null,
    deliveryDays: form.deliveryDays,
    notes,
  };
}

/** The server numbers rates in the order they were SENT; the form names them by currency. */
export function serverZoneErrors(problems: Record<string, string>, sent: ZoneRequest): ZoneErrors {
  return Object.fromEntries(Object.entries(problems).map(([field, code]) => {
    const rate = /^rates\[(\d+)\]\.(\w+)$/.exec(field);
    const currency = rate ? sent.rates[Number(rate[1])]?.currency : undefined;
    return [rate && currency ? `rates.${currency}.${rate[2]}` : field, code];
  }));
}
