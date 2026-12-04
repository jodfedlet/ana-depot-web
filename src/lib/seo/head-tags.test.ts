import { describe, expect, it } from "vitest";
import { createT } from "@/i18n/types";
import { fr } from "@/i18n/messages/fr";
import type { CategoryDto, ProductDto } from "@/lib/api/dto";
import { toProduct } from "@/lib/api/map-catalog";
import { type PageHead, categoryHead, missingHead, productHead } from "./head-tags";

const t = createT(fr, "fr");
const ORIGIN = "https://shop.example";
const category: CategoryDto = { id: "c1", slug: "maison", name: { fr: "Maison", ht: "Kay" }, description: {}, imageUrl: "https://img.example/maison.jpg", displayOrder: 1, productCount: 1, attributes: [] };
const dto: ProductDto = {
  id: "p1", sku: "CH-1", slug: "chaise-rouge", categoryId: "c1", categorySlug: "maison", name: { fr: "Chaise rouge" }, description: { fr: "Une chaise <solide>." }, brand: null, sellingUnit: "UNIT", unitNote: {},
  prices: [{ currency: "HTG", retailPrice: "1500.00", salePrice: null, minOrderQuantity: 1, wholesaleEnabled: false, wholesaleTiers: [] }],
  variants: [], images: [{ id: "i1", url: "https://img.example/chaise.jpg", alt: {}, position: 0 }], attributes: [], availability: "IN_STOCK", availableQuantity: 3, createdAt: "2026-01-01T00:00:00Z",
};
const attr = (head: PageHead, selector: string, name: string) => head.tags.find((x) => x.selector === selector)?.attrs[name];
const jsonLd = (head: PageHead) => head.tags.filter((x) => x.tag === "script").map((x) => JSON.parse(x.text as string) as Record<string, unknown>);

describe("product head (built in the browser from the API's answer)", () => {
  const product = toProduct(dto, "fr", category)!;
  const head = productHead(product, "fr", t, ORIGIN);

  it("names the product and points the canonical URL at its own slug", () => {
    expect(head.title).toBe("Chaise rouge · Ana Dépôt");
    expect(attr(head, 'link[rel="canonical"]', "href")).toBe(`${ORIGIN}/fr/products/chaise-rouge`);
    expect(attr(head, 'link[rel="alternate"][hreflang="ht"]', "href")).toBe(`${ORIGIN}/ht/products/chaise-rouge`);
    expect(attr(head, 'meta[property="og:image"]', "content")).toBe("https://img.example/chaise.jpg");
    expect(attr(head, 'meta[name="description"]', "content")).toContain("Une chaise");
  });

  it("carries the product and breadcrumb structured data, with text that cannot close the script tag", () => {
    expect(jsonLd(head).map((d) => d["@type"])).toEqual(["Product", "BreadcrumbList"]);
    expect(head.tags.filter((x) => x.tag === "script").every((x) => !x.text!.includes("<"))).toBe(true);
  });

  it("invents no absolute URL without a configured site origin", () => {
    const local = productHead(product, "fr", t, null);
    expect(local.tags.some((x) => x.tag === "link")).toBe(false);
    expect(attr(local, 'meta[property="og:url"]', "content")).toBeUndefined();
  });
});

describe("category head and missing records", () => {
  it("describes the category", () => {
    const head = categoryHead(category, "ht", t, ORIGIN);
    expect(head.title).toBe("Kay · Ana Dépôt");
    expect(attr(head, 'link[rel="canonical"]', "href")).toBe(`${ORIGIN}/ht/categories/maison`);
    expect(jsonLd(head).map((d) => d["@type"])).toEqual(["BreadcrumbList"]);
  });
  it("keeps a product or category that does not exist out of search results", () => {
    expect(attr(missingHead(), 'meta[name="robots"]', "content")).toBe("noindex, nofollow");
  });
});
