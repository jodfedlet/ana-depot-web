import type { PickupSettingsDto } from "@/lib/api/admin/dto";
import type { LTextDto } from "@/lib/api/dto";

export type LaunchStatus = "ready" | "missing" | "unknown";
export interface LaunchItem { id: "address" | "hours" | "instructions" | "phone" | "email" | "product" | "terms" | "policies"; status: LaunchStatus }

const hasText = (value: LTextDto | null | undefined) => Boolean((value?.fr ?? "").trim() || (value?.ht ?? "").trim());

/**
 * Launch checks from data the shop already has. Legal pages are in the app, so they are ready.
 * Missing address, hours, phone or email stay "missing". Nothing is invented.
 */
export function launchReadiness(input: {
  pickup: PickupSettingsDto | null;
  canReadSettings: boolean;
  activeProducts: number;
  termsConfigured: boolean;
}): LaunchItem[] {
  const settings: LaunchItem[] = input.canReadSettings ? fromPickup(input.pickup) : [
    { id: "address", status: "unknown" },
    { id: "hours", status: "unknown" },
    { id: "instructions", status: "unknown" },
    { id: "phone", status: "unknown" },
    { id: "email", status: "unknown" },
  ];
  return [
    ...settings,
    { id: "product", status: input.activeProducts >= 1 ? "ready" : "missing" },
    { id: "terms", status: input.termsConfigured ? "ready" : "missing" },
    { id: "policies", status: "ready" },
  ];
}

function fromPickup(pickup: PickupSettingsDto | null): LaunchItem[] {
  const location = pickup?.location ?? null;
  const schedule = location?.schedule ?? [];
  const hours = schedule.some((day) => day.open && day.from.trim() && day.to.trim());
  const instructions = pickup?.instructions;
  const hasInstructions = hasText(instructions?.general) || hasText(instructions?.contact) || hasText(instructions?.accepted) || hasText(instructions?.ready) || hasText(instructions?.policy);
  return [
    { id: "address", status: location?.addressLine?.trim() && location.city?.trim() ? "ready" : "missing" },
    { id: "hours", status: hours ? "ready" : "missing" },
    { id: "instructions", status: hasInstructions ? "ready" : "missing" },
    { id: "phone", status: location?.phone?.trim() ? "ready" : "missing" },
    { id: "email", status: location?.email?.trim() ? "ready" : "missing" },
  ];
}
