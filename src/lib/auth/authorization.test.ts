import { describe, expect, it } from "vitest";
import { assignableRoles } from "./authorization";

describe("roles a person may assign", () => {
  it("lets the owner assign every role, including owner", () => {
    expect(assignableRoles("OWNER")).toEqual(["OWNER", "ADMIN", "MANAGER", "STAFF"]);
  });

  it("lets an administrator assign every role except owner", () => {
    expect(assignableRoles("ADMIN")).toEqual(["ADMIN", "MANAGER", "STAFF"]);
  });

  it("lets a manager or a counter member assign nothing", () => {
    expect(assignableRoles("MANAGER")).toEqual([]);
    expect(assignableRoles("STAFF")).toEqual([]);
    expect(assignableRoles(null)).toEqual([]);
  });
});
