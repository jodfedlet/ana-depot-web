// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fr } from "@/i18n/messages/fr";
import { I18nProvider } from "@/i18n/provider";
import type { PickupSettingsDto } from "@/lib/api/admin/dto";

/**
 * D6, owner decision 2026-12-08: the approved hold period is 3 days. When the store set none (`holdPeriodDays: null`), the overview says the default
 * applies and names the number the API reports (`effectiveHoldPeriodDays`); an explicit number is shown as the store's own. The API side (unset stays
 * unset, never persisted as a fallback) is PickupHoldPeriodApiIntegrationTest in ../ana-depot-api.
 */
let pickup: PickupSettingsDto;
vi.mock("@/lib/api/admin/hooks", () => ({ useAdminResource: () => ({ data: pickup, error: null, loading: false, reload: () => {} }) }));
vi.mock("./payment-methods", () => ({ PaymentMethodsSettings: () => null }));
vi.mock("./order-terms", () => ({ OrderTermsSettings: () => null }));
vi.mock("./checkout-settings", () => ({ CashSettings: () => null }));
const { StoreSettings } = await import("./store-settings");

const base: PickupSettingsDto = {
  enabled: true, unavailableMessage: null, instructions: null, version: 3, updatedAt: null, updatedBy: null, holdPeriodDays: null, effectiveHoldPeriodDays: 3,
  location: { storeName: "Magasin", addressLine: "1 rue", city: "Port-au-Prince", region: "Ouest", country: "HT", phone: "+509 0000 0000", schedule: [] },
};
const show = () => render(<MemoryRouter><I18nProvider locale="fr" messages={fr as never}><StoreSettings /></I18nProvider></MemoryRouter>);
const holdText = (days: number, key: "holdDefault" | "holdValue") => fr.admin.settings[key].replace("{days}", String(days));

describe("store settings overview: hold period", () => {
  beforeEach(() => { pickup = { ...base }; });

  it("with no store number, shows the approved default of 3 days", () => {
    show();
    expect(screen.getByText(holdText(3, "holdDefault"))).toBeTruthy();
    expect(document.body.textContent).not.toContain("5 jours");
  });

  it("with an explicit store number, shows that number as the store's own", () => {
    pickup = { ...base, holdPeriodDays: 7, effectiveHoldPeriodDays: 7 };
    show();
    expect(screen.getByText(holdText(7, "holdValue"))).toBeTruthy();
    expect(document.body.textContent).not.toContain(holdText(3, "holdDefault"));
  });
});
