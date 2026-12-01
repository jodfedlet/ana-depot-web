import { describe, expect, it } from "vitest";
import { correlationIdFrom, isValidCorrelationId } from "./correlation";

describe("correlation ids", () => {
  it("keeps a well-formed inbound id and replaces anything else (never echoes hostile input)", () => {
    expect(correlationIdFrom("corr-1234_ABCD")).toBe("corr-1234_ABCD");
    for (const bad of ["short", "x\r\nSet-Cookie: a=b", "a".repeat(65), "", null, undefined]) {
      const id = correlationIdFrom(bad as string | null | undefined);
      expect(isValidCorrelationId(id)).toBe(true);
      expect(id).not.toBe(bad);
    }
  });
});
