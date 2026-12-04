import { describe, expect, it } from "vitest";
import { adminGateState } from "./admin-gate-state";

const me = {
  userId: "u1", email: "staff@example.test", emailVerified: true, staff: false, mfaRequired: false,
  mfaRecovered: false, role: null, permissions: [], customerProfileId: null, accountStatus: "ACTIVE" as const,
  profile: { displayName: null, firstName: null, lastName: null, avatarUrl: null, complete: false },
  preferences: { currency: null, locale: null }, capabilities: [],
};

describe("client-side admin route gate", () => {
  it("denies by default until the browser has a confirmed active backend context", () => {
    for (const context of [
      { status: "loading" as const },
      { status: "guest" as const },
      { status: "unauthorized" as const },
      { status: "unavailable" as const },
      { status: "suspended" as const, me: { ...me, accountStatus: "SUSPENDED" as const } },
      { status: "ready" as const, me },
    ]) {
      expect(adminGateState(context)).not.toBe("allowed");
    }
  });

  it("tells the person what happened, in every other situation", () => {
    expect(adminGateState({ status: "loading" })).toBe("loading");
    expect(adminGateState({ status: "guest" })).toBe("login");
    expect(adminGateState({ status: "unauthorized" })).toBe("expired");
    expect(adminGateState({ status: "unavailable" })).toBe("unavailable");
    expect(adminGateState({ status: "suspended", me: { ...me, staff: true, accountStatus: "SUSPENDED" as const } })).toBe("forbidden");
    // a customer is never sent to the verification step: that would reveal that the account is a team member's
    expect(adminGateState({ status: "ready", me })).toBe("forbidden");
  });

  it("allows only staff, and keeps MFA enrollment separate from the administration", () => {
    expect(adminGateState({ status: "ready", me: { ...me, staff: true } })).toBe("allowed");
    expect(adminGateState({ status: "ready", me: { ...me, mfaRequired: true } })).toBe("mfa");
  });
});
