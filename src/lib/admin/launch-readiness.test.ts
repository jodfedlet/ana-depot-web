import { describe, expect, it } from "vitest";
import type { PickupSettingsDto } from "@/lib/api/admin/dto";
import { launchReadiness } from "./launch-readiness";

const pickup = (over: Partial<PickupSettingsDto> = {}): PickupSettingsDto => ({
  enabled: true, unavailableMessage: null, location: {
    storeName: "Ana", addressLine: "1 rue", city: "Okap", phone: "+509 1", email: "shop@example.test",
    schedule: [{ day: 1, open: true, from: "09:00", to: "16:00" }],
  },
  instructions: { general: { fr: "Apportez la référence.", ht: "" } },
  holdPeriodDays: 2, version: 1, updatedAt: null, updatedBy: null,
  ...over,
});

describe("launch readiness", () => {
  it("is ready when pickup, a product and the terms version are present, and policies are already in the app", () => {
    const items = launchReadiness({ pickup: pickup(), canReadSettings: true, activeProducts: 3, termsConfigured: true });
    expect(items.every((item) => item.status === "ready")).toBe(true);
  });

  it("lists missing business details and does not invent them", () => {
    const items = launchReadiness({
      pickup: pickup({ location: { storeName: "Ana", addressLine: "", city: "", phone: "", email: "", schedule: [] }, instructions: { general: { fr: "", ht: "" } } }),
      canReadSettings: true, activeProducts: 0, termsConfigured: false,
    });
    const missing = items.filter((item) => item.status === "missing").map((item) => item.id);
    expect(missing).toEqual(["address", "hours", "instructions", "phone", "email", "product", "terms"]);
    expect(items.find((item) => item.id === "policies")?.status).toBe("ready");
  });

  it("does not call settings missing when this role cannot read them", () => {
    const items = launchReadiness({ pickup: null, canReadSettings: false, activeProducts: 1, termsConfigured: true });
    expect(items.filter((item) => item.id !== "product" && item.id !== "terms" && item.id !== "policies").every((item) => item.status === "unknown")).toBe(true);
  });
});
