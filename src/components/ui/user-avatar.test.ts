import { describe, expect, it } from "vitest";
import { initialsOf } from "./user-avatar";

describe("initialsOf", () => {
  it("first and last initial, letters only, upper case", () => {
    expect(initialsOf("Marie Joseph")).toBe("MJ");
    expect(initialsOf("  jean   baptiste  de la croix ")).toBe("JC");
    expect(initialsOf("Émilie")).toBe("É");
    expect(initialsOf("🙂 123")).toBeNull();
    expect(initialsOf("")).toBeNull();
    expect(initialsOf(null)).toBeNull();
  });
});
