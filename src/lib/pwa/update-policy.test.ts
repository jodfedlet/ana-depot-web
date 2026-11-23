import { describe, expect, it } from "vitest";
import { UPDATE_IDLE_MS, UPDATE_RELOAD_COOLDOWN_MS, canApplyUpdate, isUpdateBlockedPath, type UpdateContext } from "./update-policy";

const calm: UpdateContext = { trigger: "route-change", pathname: "/fr/products", busy: false, sinceLastReloadMs: null, idleMs: 0 };

describe("when a new deployment may be applied", () => {
  it("applies on a page change, in the background, and when told to continue, if nothing is going on", () => {
    for (const trigger of ["route-change", "hidden", "continue"] as const) expect(canApplyUpdate({ ...calm, trigger })).toBe(true);
  });

  it("never while a write, an upload, typed text or an unsaved-changes guard is active", () => {
    for (const trigger of ["route-change", "hidden", "idle", "continue"] as const) {
      expect(canApplyUpdate({ ...calm, trigger, busy: true, idleMs: UPDATE_IDLE_MS * 10 })).toBe(false);
    }
  });

  it.each(["/fr/reserve", "/ht/reserve/confirm", "/fr/reservations", "/fr/reservations/ANA-ABC123", "/ht/auth/login", "/fr/auth/mfa", "/fr/payment/return"])(
    "never on %s (reserving, paying, signing in)", (pathname) => {
      expect(isUpdateBlockedPath(pathname)).toBe(true);
      expect(canApplyUpdate({ ...calm, pathname })).toBe(false);
    });

  it.each(["/fr", "/fr/products/chaise", "/fr/cart", "/ht/admin/dashboard", "/fr/admin/products/new", "/fr/account"])("on %s a calm moment is enough", (pathname) => {
    expect(isUpdateBlockedPath(pathname)).toBe(false);
    expect(canApplyUpdate({ ...calm, pathname })).toBe(true);
  });

  it("does not match look-alike paths", () => {
    expect(isUpdateBlockedPath("/fr/reserves-speciales")).toBe(false);
    expect(isUpdateBlockedPath("/fr/products/reserve")).toBe(false);
  });

  it("an idle check needs a really idle visible tab", () => {
    expect(canApplyUpdate({ ...calm, trigger: "idle", idleMs: UPDATE_IDLE_MS - 1 })).toBe(false);
    expect(canApplyUpdate({ ...calm, trigger: "idle", idleMs: UPDATE_IDLE_MS })).toBe(true);
  });

  it("never reloads twice within the cooldown (no reload loop), then allows again", () => {
    expect(canApplyUpdate({ ...calm, sinceLastReloadMs: 0 })).toBe(false);
    expect(canApplyUpdate({ ...calm, sinceLastReloadMs: UPDATE_RELOAD_COOLDOWN_MS - 1 })).toBe(false);
    expect(canApplyUpdate({ ...calm, sinceLastReloadMs: UPDATE_RELOAD_COOLDOWN_MS })).toBe(true);
  });

  it("a stamp from the future (the clock was set back) does not block updates for ever", () => {
    expect(canApplyUpdate({ ...calm, sinceLastReloadMs: -5 })).toBe(true);
  });
});
