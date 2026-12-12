import { describe, expect, it } from "vitest";
import { trimClass } from "./product-card";

/** Cards visible per width for a shelf of `count`: 2 columns on phones, 3 from md, 4 from lg. */
const visible = (count: number, hidden: string) => Array.from({ length: count }, (_, i) => trimClass(i, count)).filter((c) => !c.split(" ").includes(hidden)).length;

describe("home shelf trimming (no half-empty last row)", () => {
  it("keeps full rows at every width", () => {
    expect([visible(8, "max-md:hidden"), visible(8, "md:max-lg:hidden"), visible(8, "lg:hidden")]).toEqual([8, 6, 8]);
    expect([visible(5, "max-md:hidden"), visible(5, "md:max-lg:hidden"), visible(5, "lg:hidden")]).toEqual([4, 3, 4]);
    expect([visible(7, "max-md:hidden"), visible(7, "md:max-lg:hidden"), visible(7, "lg:hidden")]).toEqual([6, 6, 4]);
  });
  it("never hides a shelf shorter than one row", () => {
    expect([visible(3, "max-md:hidden"), visible(3, "md:max-lg:hidden"), visible(3, "lg:hidden")]).toEqual([2, 3, 3]);
    expect(visible(1, "max-md:hidden")).toBe(1);
  });
});
