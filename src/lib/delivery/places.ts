import type { Department, DeliveryZoneView } from "./types";

/** Communes and localities the store's zones name, offered as typing suggestions only: any value may be typed and the server decides. */
export function placeSuggestions(zones: readonly DeliveryZoneView[], department: Department | "", commune: string): { communes: string[]; localities: string[] } {
  const areas = zones.flatMap((z) => z.areas).filter((a) => a.department === department);
  const unique = (values: (string | undefined)[]) => [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "fr"));
  const wanted = commune.trim().toLocaleLowerCase("fr");
  return {
    communes: unique(areas.map((a) => a.commune)),
    localities: unique(areas.filter((a) => a.commune?.toLocaleLowerCase("fr") === wanted).map((a) => a.locality)),
  };
}

/** "2–3" or "2" from the store's own estimate; empty when the store gave none. */
export function dayRange(minDays?: number, maxDays?: number): string {
  const low = minDays ?? maxDays;
  const high = maxDays ?? minDays;
  if (low === undefined || high === undefined) return "";
  return low === high ? String(low) : `${low}–${high}`;
}
