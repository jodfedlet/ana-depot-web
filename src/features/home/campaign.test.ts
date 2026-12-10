import { describe, expect, it } from "vitest";
import { CATEGORY_ART, categoryArt, categoryArtKey, OFFERS_ART } from "./campaign";

const named = (name: string, slug = "x") => ({ name, slug });

describe("category still lifes", () => {
  it("recognizes the store's categories in fr, ht and en, with or without accents", () => {
    expect(categoryArtKey(named("Chaussures"))).toBe("footwear");
    expect(categoryArtKey(named("Soulye"))).toBe("footwear");
    expect(categoryArtKey(named("Cuisine et maison"))).toBe("kitchen");
    expect(categoryArtKey(named("Beauté & hygiène"))).toBe("beauty");
    expect(categoryArtKey(named("Quincaillerie"))).toBe("hardware");
    expect(categoryArtKey(named("Zouti"))).toBe("hardware");
    expect(categoryArtKey(named("Vêtements"))).toBe("textiles");
    expect(categoryArtKey(named("Rad"))).toBe("textiles");
    expect(categoryArtKey(named("Maison"))).toBe("furniture");
    expect(categoryArtKey(named("Mèb"))).toBe("furniture");
    expect(categoryArtKey(named("Home", "home"))).toBe("furniture");
  });
  it("does not match a short word inside an unrelated one", () => {
    expect(categoryArtKey(named("Radios", "radios"))).toBeUndefined();
    expect(categoryArtKey(named("Jouets", "jouets"))).toBeUndefined();
    expect(categoryArtKey(named("Radiateurs", "radiateurs"))).toBeUndefined();
  });
  it("alternates neutral compositions for categories it does not recognize", () => {
    expect(categoryArt([named("Jouets"), named("Maison"), named("Papeterie")])).toEqual([CATEGORY_ART.general, CATEGORY_ART.furniture, OFFERS_ART]);
  });
});
