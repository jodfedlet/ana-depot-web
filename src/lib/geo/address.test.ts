import { describe, expect, it } from "vitest";
import { addressErrors, addressLines, deliveryAddressRequest, draftView, emptyAddress, placeKnown, quoteDestination, serverAddressErrors, withCommune, withCountry, withDepartment, withSection, type AddressDraft } from "./address";
import { haitiDivisionsFixture as divisions } from "./haiti.fixture";

const OUEST = "HT01";
const ARTIBONITE = "HT05";
const commune = (dep: string, name: string) => divisions.departments.find((d) => d.id === dep)!.communes.find((c) => c.name === name)!;
const gonaives = commune(ARTIBONITE, "Gonaïves");
const delmas = commune(OUEST, "Delmas");

const haiti = (patch: Partial<AddressDraft> = {}): AddressDraft => ({
  ...emptyAddress, country: "HT", departmentId: ARTIBONITE, communeId: gonaives.id, sectionId: gonaives.sections[0].id, locality: "Raboteau", street: "7, rue Louverture", ...patch,
});

describe("dependent choices are cleared when a choice above them changes", () => {
  it("another country clears every place chosen or typed for the previous one, and keeps the street details", () => {
    const next = withCountry(haiti({ landmark: "Près du marché", region: "x", city: "y", postalCode: "z" }), "CA");
    expect(next).toMatchObject({ country: "CA", departmentId: "", communeId: "", sectionId: "", locality: "", region: "", city: "", postalCode: "" });
    expect(next.street).toBe("7, rue Louverture");
    expect(next.landmark).toBe("Près du marché");
  });
  it("choosing the same country again changes nothing", () => {
    const a = haiti();
    expect(withCountry(a, "HT")).toBe(a);
  });
  it("another department clears the commune and the section", () => {
    expect(withDepartment(haiti(), OUEST)).toMatchObject({ departmentId: OUEST, communeId: "", sectionId: "" });
  });
  it("another commune clears the section only", () => {
    const saintMarc = commune(ARTIBONITE, "Saint-Marc").id;
    expect(withCommune(haiti(), saintMarc)).toMatchObject({ departmentId: ARTIBONITE, communeId: saintMarc, sectionId: "", locality: "Raboteau" });
  });
  it("a section is set without touching the rest", () => {
    expect(withSection(haiti({ sectionId: "" }), gonaives.sections[1].id).sectionId).toBe(gonaives.sections[1].id);
  });
});

describe("what can be asked and what must be filled", () => {
  it("Haiti needs a department and a commune to price; another country needs its city", () => {
    expect(placeKnown({ ...emptyAddress, country: "HT", departmentId: OUEST })).toBe(false);
    expect(placeKnown({ ...emptyAddress, country: "HT", departmentId: OUEST, communeId: delmas.id })).toBe(true);
    expect(placeKnown({ ...emptyAddress, country: "FR" })).toBe(false);
    expect(placeKnown({ ...emptyAddress, country: "FR", city: "Paris" })).toBe(true);
  });
  it("names every missing required field for Haiti", () => {
    expect(addressErrors({ ...emptyAddress, country: "HT" })).toEqual({ departmentId: "department", communeId: "commune", locality: "locality", street: "street" });
    expect(addressErrors(haiti())).toEqual({});
    expect(addressErrors(haiti({ sectionId: "" }))).toEqual({}); // the section is optional
  });
  it("asks other countries only for what every country has", () => {
    expect(addressErrors({ ...emptyAddress })).toEqual({ country: "country", street: "street" });
    expect(addressErrors({ ...emptyAddress, country: "JM", city: "Kingston", street: "2 Hope Road" })).toEqual({}); // no postal code, region or district needed
    expect(addressErrors({ ...emptyAddress, country: "US", city: "Miami", street: "1 Main St", postalCode: "33101<>" })).toEqual({ postalCode: "postalCode" });
    expect(addressErrors({ ...emptyAddress, country: "US", city: "Miami", street: "1 Main St", phone: "abc" })).toEqual({ phone: "phone" });
  });
});

describe("requests", () => {
  it("Haiti sends identifiers, never names", () => {
    expect(quoteDestination(haiti())).toEqual({ country: "HT", departmentId: ARTIBONITE, communeId: gonaives.id, sectionId: gonaives.sections[0].id, locality: "Raboteau" });
    const body = deliveryAddressRequest(haiti({ landmark: " Près du marché ", phone: "" }));
    expect(body).toMatchObject({ street: "7, rue Louverture", landmark: "Près du marché", phone: undefined });
    expect(body).not.toHaveProperty("city");
  });
  it("another country never sends a Haitian field", () => {
    const body = deliveryAddressRequest({ ...emptyAddress, country: "CA", city: " Montréal ", region: "Québec", postalCode: "H2T 1S1", street: "5500 av. du Parc", addressLine2: "App. 4" });
    expect(body).toEqual({ country: "CA", region: "Québec", city: "Montréal", district: undefined, postalCode: "H2T 1S1", street: "5500 av. du Parc", addressLine2: "App. 4", landmark: undefined, directions: undefined, phone: undefined });
    expect(body).not.toHaveProperty("departmentId");
  });
  it("the server's field problems mark the right inputs", () => {
    expect(serverAddressErrors({ "delivery.communeId": "not_in_department", "delivery.sectionId": "not_in_commune", "delivery.street": "required", "contact.phone": "invalid", "delivery.commune": "invalid" }))
      .toEqual({ communeId: "invalid", sectionId: "notInCommune", street: "required" });
    expect(serverAddressErrors({ "delivery.communeId": "not_in_department" })).toEqual({ communeId: "notInDepartment" });
  });
});

describe("display", () => {
  it("a Haitian address shows its section, commune and department as the dataset spells them", () => {
    const lines = addressLines(draftView(haiti({ landmark: "x" }), divisions), "fr");
    expect(lines).toEqual(["7, rue Louverture", `Raboteau, ${gonaives.sections[0].name}, Gonaïves, Artibonite`, "Haïti"]);
  });
  it("an address abroad shows its city, region, postal code and country in the reader's language", () => {
    const view = draftView({ ...emptyAddress, country: "CA", city: "Montréal", region: "Québec", postalCode: "H2T 1S1", street: "5500 av. du Parc", addressLine2: "App. 4" }, undefined);
    expect(addressLines(view, "fr")).toEqual(["5500 av. du Parc, App. 4", "Montréal, Québec, H2T 1S1", "Canada"]);
    expect(addressLines({ ...view, country: "US" }, "en").at(-1)).toBe("United States");
  });
});
