import { describe, expect, it } from "vitest";
import { countries, countryName, flagOf, isCountryCode, ISO_COUNTRY_CODES } from "./countries";

describe("countries", () => {
  it("lists every assigned ISO 3166-1 alpha-2 code once (the API checks the same 249)", () => {
    expect(ISO_COUNTRY_CODES).toHaveLength(249);
    expect(new Set(ISO_COUNTRY_CODES).size).toBe(249);
    expect(ISO_COUNTRY_CODES.every((c) => /^[A-Z]{2}$/.test(c))).toBe(true);
    expect(isCountryCode("HT")).toBe(true);
    expect(isCountryCode("ht")).toBe(false);
    expect(isCountryCode("XX")).toBe(false);
  });
  it("is alphabetical in the interface language, with names and flags", () => {
    for (const locale of ["fr", "en", "ht"]) {
      const list = countries(locale);
      expect(list).toHaveLength(249);
      const collator = new Intl.Collator(locale === "ht" ? "fr" : locale, { sensitivity: "base" });
      for (let i = 1; i < list.length; i++) expect(collator.compare(list[i - 1].name, list[i].name)).toBeLessThanOrEqual(0);
    }
    expect(countries("fr").find((c) => c.code === "HT")).toEqual({ code: "HT", name: "Haïti", flag: "🇭🇹" });
  });
  it("names countries in French for Creole (Intl has no Creole names) and builds flags from the code", () => {
    expect(countryName("HT", "ht")).toBe("Haïti");
    expect(countryName("HT", "en")).toBe("Haiti");
    expect(countryName("DO", "fr")).toBe("République dominicaine");
    expect(flagOf("CA")).toBe("🇨🇦");
  });
});
