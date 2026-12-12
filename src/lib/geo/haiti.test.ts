import { describe, expect, it } from "vitest";
import { communesOf, departmentsOf, findCommune, searchKey, sectionsOf } from "./haiti";
import { haitiDivisionsFixture as divisions } from "./haiti.fixture";

const names = (xs: { name: string }[]) => xs.map((x) => x.name);

describe("Haiti's hierarchy, followed by identifier", () => {
  it("lists the ten departments alphabetically, as the dataset spells them", () => {
    expect(names(departmentsOf(divisions))).toEqual(["Artibonite", "Centre", "Grande'Anse", "Nippes", "Nord", "Nord-Est", "Nord-Ouest", "Ouest", "Sud", "Sud-Est"]);
    expect(divisions.departments.reduce((n, d) => n + d.communes.length, 0)).toBe(140);
  });
  it("offers only the communes of the chosen department: Gonaïves is in Artibonite, never in Ouest", () => {
    const ouest = names(communesOf(divisions, "HT01"));
    expect(ouest).toHaveLength(20);
    expect(ouest).toEqual(expect.arrayContaining(["Port-au-Prince", "Carrefour", "Delmas", "Pétion-Ville", "Tabarre"]));
    expect(ouest).not.toContain("Gonaïves");
    const artibonite = names(communesOf(divisions, "HT05"));
    expect(artibonite).toEqual(expect.arrayContaining(["Gonaïves", "Saint-Marc", "Dessalines", "Verrettes"]));
    expect(communesOf(divisions, "")).toEqual([]);
  });
  it("offers only the sections of the chosen commune, and none for a commune of another department", () => {
    const gonaives = communesOf(divisions, "HT05").find((c) => c.name === "Gonaïves")!;
    const sections = sectionsOf(divisions, "HT05", gonaives.id);
    expect(sections.length).toBeGreaterThan(0);
    expect(sections.every((s) => s.id.startsWith(`${gonaives.id}-`))).toBe(true);
    expect(sectionsOf(divisions, "HT01", gonaives.id)).toEqual([]); // the pair does not exist
    expect(findCommune(divisions, "HT01", gonaives.id)).toBeUndefined();
  });
  it("searches ignoring accents and case", () => {
    expect(searchKey("Gonaïves")).toBe(searchKey("GONAIVES"));
    expect(searchKey("Pétion-Ville")).toBe("petion ville");
  });
});
