import { describe, expect, it } from "vitest";
import { canOpenAdminPage, requiredPermission } from "./access";

/** The D14 page table, restated independently of the implementation. The server enforces the same rules; this only keeps the screens from offering what it refuses. */
const STAFF = ["RESERVATIONS", "PAYMENTS_RECORD", "INVENTORY_VIEW", "CUSTOMERS_VIEW", "NOTIFICATIONS_VIEW"];
const MANAGER = [...STAFF, "PAYMENTS_CORRECT", "PAYMENTS_VERIFY", "INVENTORY_ADJUST", "CATALOG_MANAGE", "CUSTOMERS_EDIT", "REPORTS_VIEW", "NOTIFICATIONS_RESEND"];
const ADMIN = [...MANAGER, "SETTINGS_MANAGE", "TEAM_MANAGE"];
const OWNER = [...ADMIN, "SECURITY_MANAGE"];

describe("administration page access by role", () => {
  it.each([
    ["/admin", true, true, true, true],
    ["/admin/dashboard", true, true, true, true],
    ["/admin/reservations", true, true, true, true],
    ["/admin/reservations/ANA-ABC123", true, true, true, true],
    ["/admin/inventory", true, true, true, true],
    ["/admin/delivery", true, true, true, true],
    ["/admin/delivery/11111111-1111-1111-1111-111111111111", true, true, true, true],
    ["/admin/delivery/new", false, false, true, true],
    ["/admin/customers", true, true, true, true],
    ["/admin/customers/123", true, true, true, true],
    ["/admin/notifications", true, true, true, true],
    ["/admin/payments", false, true, true, true],
    ["/admin/manual-payments", false, true, true, true],
    ["/admin/manual-payments/11111111-1111-1111-1111-111111111111", false, true, true, true],
    ["/admin/payment-methods", false, false, true, true],
    ["/admin/reports", false, true, true, true],
    ["/admin/products", false, true, true, true],
    ["/admin/products/new", false, true, true, true],
    ["/admin/categories", false, true, true, true],
    ["/admin/team", false, false, true, true],
    ["/admin/settings", false, false, true, true],
    ["/admin/pickup-settings", false, false, true, true],
    ["/admin/anything-new", false, false, false, true],   // unlisted pages are closed to everyone but the owner, like the API
  ])("%s -> staff %s, manager %s, admin %s, owner %s", (path, staff, manager, admin, owner) => {
    expect(canOpenAdminPage(STAFF, path)).toBe(staff);
    expect(canOpenAdminPage(MANAGER, path)).toBe(manager);
    expect(canOpenAdminPage(ADMIN, path)).toBe(admin);
    expect(canOpenAdminPage(OWNER, path)).toBe(owner);
  });

  it("ignores a trailing slash and never matches a longer sibling name", () => {
    expect(requiredPermission("/admin/team/")).toBe("TEAM_MANAGE");
    expect(requiredPermission("/admin/reservations-archive")).toBe("SECURITY_MANAGE");   // not a prefix match on the word; unlisted pages are owner-only
  });

  it("denies everything when no permission was granted", () => {
    expect(canOpenAdminPage([], "/admin/reservations")).toBe(false);
    expect(canOpenAdminPage([], "/admin")).toBe(true);   // the home page decides what to show; its data calls are authorized by the server
  });
});
