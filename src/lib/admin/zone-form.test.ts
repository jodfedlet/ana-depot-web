import { describe, expect, it } from "vitest";
import type { AdminZone } from "@/lib/api/admin/dto";
import { emptyZoneForm, serverZoneErrors, validateZone, zoneRequest, zoneToForm } from "./zone-form";

const zone: AdminZone = {
  id: "z1", version: 3, name: "Port-au-Prince centre", status: "PAUSED", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", openOrders: 0, totalOrders: 0,
  areas: [{ department: "OUEST", commune: "Delmas", locality: null }],
  rates: [{ currency: "HTG", fee: "250.00", minimumOrder: "1000.00" }, { currency: "USD", fee: "0.00", minimumOrder: null }],
  minDays: 1, maxDays: 3, deliveryDays: ["FRIDAY", "MONDAY"], notes: { fr: "Appelez avant." },
};

describe("delivery zone form", () => {
  it("round-trips a saved zone without changing it, including a free fee and the version", () => {
    const request = zoneRequest(zoneToForm(zone), zone.version);
    expect(request).toEqual({
      version: 3, name: zone.name, status: "PAUSED", areas: zone.areas, rates: zone.rates, minDays: 1, maxDays: 3, deliveryDays: ["MONDAY", "FRIDAY"], notes: { fr: "Appelez avant." },
    });
    expect(validateZone(zoneToForm(zone))).toEqual({});
  });

  it("asks for a name, a place and at least one fee", () => {
    expect(validateZone(emptyZoneForm())).toEqual({ name: "required", "areas[0].department": "required", rates: "required" });
  });

  it("sends only the currencies that were switched on, accepting a decimal comma, and never converts one into the other", () => {
    const form = emptyZoneForm();
    form.rates = form.rates.map((r) => (r.currency === "USD" ? { ...r, enabled: true, fee: "4,50" } : { ...r, fee: "999" }));
    expect(zoneRequest(form).rates).toEqual([{ currency: "USD", fee: "4.50", minimumOrder: null }]);
    expect(zoneRequest(form)).not.toHaveProperty("version");
  });

  it("refuses a locality without its commune, a malformed fee and a reversed delay", () => {
    const form = zoneToForm(zone);
    form.areas = [{ department: "OUEST", communeId: "", commune: " ", locality: "Delmas 33" }];
    form.rates = form.rates.map((r) => (r.currency === "HTG" ? { ...r, fee: "-5" } : r));
    form.minDays = "5";
    form.maxDays = "2";
    expect(validateZone(form)).toEqual({ "areas[0].commune": "required", "rates.HTG.fee": "invalid", maxDays: "invalid" });
  });

  it("maps the server's rate positions back to the currency that was sent there", () => {
    const form = zoneToForm(zone);
    form.rates = form.rates.map((r) => (r.currency === "HTG" ? { ...r, enabled: false } : r));
    expect(serverZoneErrors({ "rates[0].fee": "invalid", name: "too_long" }, zoneRequest(form))).toEqual({ "rates.USD.fee": "invalid", name: "too_long" });
  });
});
