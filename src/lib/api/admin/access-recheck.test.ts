import { describe, expect, it } from "vitest";
import type { MeDto } from "../dto";
import { ApiError } from "../http";
import { isAccessRefusal, verdictAfterRefusal, type WhoAmI } from "./access-recheck";

const known = { role: "OWNER", permissions: ["RESERVATIONS", "TEAM_MANAGE"] };
const me = (over: Partial<MeDto>): WhoAmI => ({ kind: "me", me: { userId: "u", email: null, emailVerified: true, staff: true, role: "OWNER", permissions: ["TEAM_MANAGE", "RESERVATIONS"], customerProfileId: null, accountStatus: "ACTIVE", ...over } });

describe("what an open administration page does after the API refused a call", () => {
  it("leaves when the person is no longer staff (role removed at the provider), with the gate deciding what to show", () => {
    expect(verdictAfterRefusal(me({ staff: false, role: null, permissions: [] }), known)).toBe("leave");
  });
  it("leaves when the account was suspended, or the second factor is now required, or the session is gone", () => {
    expect(verdictAfterRefusal(me({ accountStatus: "SUSPENDED" }), known)).toBe("leave");
    expect(verdictAfterRefusal(me({ staff: false, mfaRequired: true }), known)).toBe("leave");
    expect(verdictAfterRefusal({ kind: "unauthenticated" }, known)).toBe("leave");
  });
  it("reloads when the person is still staff but their role or permissions changed, so the menu follows", () => {
    expect(verdictAfterRefusal(me({ role: "MANAGER", permissions: ["RESERVATIONS"] }), known)).toBe("reload");
    expect(verdictAfterRefusal(me({ permissions: ["RESERVATIONS"] }), known)).toBe("reload");
  });
  it("stays when nothing changed (the refusal was about one action) and when the API could not be asked", () => {
    expect(verdictAfterRefusal(me({}), known)).toBe("stay");
    expect(verdictAfterRefusal({ kind: "unreachable" }, known)).toBe("stay");
  });
  it("treats only 401 and 403 as an access refusal", () => {
    expect(isAccessRefusal(new ApiError({ status: 403, code: "forbidden" }))).toBe(true);
    expect(isAccessRefusal(new ApiError({ status: 401, code: "session_expired" }))).toBe(true);
    for (const status of [400, 404, 409, 422, 429, 500]) expect(isAccessRefusal(new ApiError({ status, code: "x" }))).toBe(false);
    expect(isAccessRefusal(new Error("boom"))).toBe(false);
  });
});
