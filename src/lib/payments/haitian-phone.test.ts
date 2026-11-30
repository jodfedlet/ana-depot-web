import { describe, expect, it } from "vitest";
import { formatHaitianPhone, tryNormalizeHaitianPhone } from "./haitian-phone";

describe("Haitian phone numbers", () => {
  it.each([
    ["+509 3712 3456", "+50937123456"],
    ["00509-3712-3456", "+50937123456"],
    ["509 37123456", "+50937123456"],
    ["(509) 3712-3456", "+50937123456"],
    ["3712 3456", "+50937123456"],
    ["+509.3712.3456", "+50937123456"],
  ])("normalizes %s", (input, expected) => {
    expect(tryNormalizeHaitianPhone(input)).toBe(expected);
  });

  it("rejects other countries, incomplete numbers and junk", () => {
    for (const bad of ["+1 202 555 0143", "+509 371 234", "+509 371234567", "07123456", "17123456", "abc", "+", "++50937123456", "", "   ", null, undefined]) {
      expect(tryNormalizeHaitianPhone(bad)).toBeNull();
    }
  });

  it("formats the canonical number for display", () => {
    expect(formatHaitianPhone("+50937123456")).toBe("+509 3712 3456");
  });
});
