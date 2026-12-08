import { describe, expect, it } from "vitest";
import type { Product } from "@/lib/catalog-types";
import { breadcrumbJsonLd, decimalPrice, jsonLdString, organizationJsonLd, productJsonLd, productOffers, websiteJsonLd } from "./jsonld";
import { PRIVATE_PATHS, buildHead, documentTitle, renderHeadHtml, type HeadTag } from "./head";
import { absoluteUrl, languageAlternates, localizedPath, seoWarnings, siteOrigin } from "./site";
import { buildSitemap } from "./sitemap";
import { plainSnippet } from "./text";

const ORIGIN = "https://shop.example";

describe("site origin and URLs", () => {
  it("accepts only an http(s) origin and drops any path", () => {
    expect(siteOrigin({ VITE_SITE_URL: "https://shop.example/some/path?x=1" })).toBe(ORIGIN);
    expect(siteOrigin({ VITE_SITE_URL: "javascript:alert(1)" })).toBeNull();
    expect(siteOrigin({ VITE_SITE_URL: "not a url" })).toBeNull();
  });
  it("falls back to localhost in development only; production without a value has no origin", () => {
    expect(siteOrigin({ NODE_ENV: "development" })).toBe("http://localhost:5173");
    expect(siteOrigin({ NODE_ENV: "production" })).toBeNull();
    expect(seoWarnings({ NODE_ENV: "production" })).toHaveLength(1);
    expect(seoWarnings({ NODE_ENV: "production", VITE_SITE_URL: ORIGIN })).toHaveLength(0);
  });
  it("builds localized paths and hreflang alternates with x-default", () => {
    expect(localizedPath("fr", "/")).toBe("/fr");
    expect(localizedPath("ht", "/products/x")).toBe("/ht/products/x");
    expect(absoluteUrl("fr", "/products", ORIGIN)).toBe(`${ORIGIN}/fr/products`);
    expect(absoluteUrl("fr", "/products", null)).toBeNull();
    expect(languageAlternates("/products/x", ORIGIN)).toEqual({ fr: `${ORIGIN}/fr/products/x`, ht: `${ORIGIN}/ht/products/x`, "x-default": `${ORIGIN}/fr/products/x` });
  });
});

describe("plainSnippet", () => {
  it("collapses whitespace and cuts at a word boundary", () => {
    expect(plainSnippet("  a   b\n\nc ")).toBe("a b c");
    const long = "mot ".repeat(100);
    const s = plainSnippet(long, 50);
    expect(s.length).toBeLessThanOrEqual(50);
    expect(s.endsWith("…")).toBe(true);
    expect(s).not.toMatch(/mo…$/);
  });
  it("handles empty input", () => expect(plainSnippet(undefined)).toBe(""));
});

describe("buildHead", () => {
  const meta = (tags: HeadTag[], key: string) => tags.find((t) => t.tag === "meta" && (t.attrs.name === key || t.attrs.property === key)) as { attrs: Record<string, string> } | undefined;
  const links = (tags: HeadTag[], rel: string) => tags.filter((t) => t.tag === "link" && t.attrs.rel === rel).map((t) => (t as { attrs: Record<string, string> }).attrs);
  it("has one canonical per page, hreflang, Open Graph and Twitter", () => {
    const tags = buildHead({ locale: "ht", path: "/products/x", title: "X", description: "D", image: "https://img.example/x.jpg", ogType: "product" }, ORIGIN);
    expect(tags[0]).toEqual({ tag: "title", text: "X · Ana Dépôt" });
    expect(links(tags, "canonical")).toEqual([{ rel: "canonical", href: `${ORIGIN}/ht/products/x` }]);
    expect(links(tags, "alternate").map((a) => [a.hreflang, a.href])).toEqual([["fr", `${ORIGIN}/fr/products/x`], ["ht", `${ORIGIN}/ht/products/x`], ["x-default", `${ORIGIN}/fr/products/x`]]);
    expect(meta(tags, "og:url")?.attrs.content).toBe(`${ORIGIN}/ht/products/x`);
    expect(meta(tags, "og:locale")?.attrs.content).toBe("ht_HT");
    expect(meta(tags, "og:type")?.attrs.content).toBe("product");
    expect(meta(tags, "og:image")?.attrs.content).toBe("https://img.example/x.jpg");
    expect(meta(tags, "twitter:card")?.attrs.content).toBe("summary_large_image");
    expect(meta(tags, "robots")).toBeUndefined();
  });
  it("omits absolute URLs without an origin and supports noindex (no canonical on a noindex page)", () => {
    const tags = buildHead({ locale: "fr", path: "/info/terms", title: "T", noindex: true }, null);
    expect(links(tags, "canonical")).toEqual([]);
    expect(meta(tags, "robots")?.attrs.content).toBe("noindex, follow");
    expect(meta(tags, "twitter:card")?.attrs.content).toBe("summary");
    expect(JSON.stringify(tags)).not.toContain("http");
  });
  it("keeps the administration out of search engines, without social cards", () => {
    const tags = buildHead({ locale: "fr", title: "Produits", area: "admin" }, ORIGIN);
    expect(tags[0]).toEqual({ tag: "title", text: "Produits · Ana Dépôt Admin" });
    expect(meta(tags, "robots")?.attrs.content).toBe("noindex, nofollow");
    expect(tags.some((t) => t.tag === "meta" && t.attrs.property?.startsWith("og:"))).toBe(false);
    expect(documentTitle({ area: "admin" })).toBe("Ana Dépôt · Admin");
    expect(documentTitle({ title: "Ana Dépôt — Boutique", absoluteTitle: true })).toBe("Ana Dépôt — Boutique");
  });
  it("renders static HTML with escaped attributes, every tag marked data-seo", () => {
    const html = renderHeadHtml(buildHead({ locale: "fr", path: "/", title: 'A "quoted" <b>', description: "x & y", jsonLd: [{ name: "</script>" }] }, ORIGIN));
    expect(html).toContain("<title data-seo>A &quot;quoted&quot; &lt;b&gt; · Ana Dépôt</title>");
    expect(html).toContain('content="x &amp; y"');
    expect(html).not.toContain("</script><");
    for (const line of html.split("\n")) expect(line).toContain("data-seo");
  });
});

const product = (over: Partial<Product> = {}): Product => ({
  id: "p1", slug: "tee-shirt", sku: "TS-1", name: "Tee-shirt", description: ["Coton doux.", "Lavable."], categorySlug: "vetements", categoryName: "Vêtements", brand: "Marque",
  price: { amount: 150000, currency: "HTG" }, offers: [
    { currency: "HTG", price: { amount: 150000, currency: "HTG" }, pricing: {} as never, minOrderQty: 1, hasWholesale: true, variantPrices: {} },
    { currency: "USD", price: { amount: 1050, currency: "USD" }, compareAtPrice: { amount: 1200, currency: "USD" }, pricing: {} as never, minOrderQty: 1, hasWholesale: false, variantPrices: {} },
  ],
  images: [{ src: "https://img.example/a.jpg", alt: "a" }, { src: "/sample/placeholder.svg", alt: "p" }], availability: "in_stock", options: [], variants: [], attributes: {}, specifications: [],
  createdAt: "2026-01-01T00:00:00Z", featuredRank: 0, unit: "unit", pricing: {} as never, minOrderQty: 1, hasWholesale: true, ...over,
}) as Product;

describe("JSON-LD", () => {
  it("formats decimal prices from minor units without float drift", () => {
    expect(decimalPrice(150000, "HTG")).toBe("1500.00");
    expect(decimalPrice(5, "USD")).toBe("0.05");
    expect(decimalPrice(1050, "USD")).toBe("10.50");
  });
  it("escapes everything that could close the script tag", () => {
    const s = jsonLdString({ name: "</script><script>alert(1)</script> & <b>" });
    expect(s).not.toContain("<");
    expect(s).not.toContain(">");
    expect(JSON.parse(s).name).toBe("</script><script>alert(1)</script> & <b>");
  });
  it("emits ONE offer per currency with its own priceCurrency (sale price as the price) and the API's availability", () => {
    const offers = productOffers(product(), `${ORIGIN}/fr/products/tee-shirt`);
    expect(offers).toHaveLength(2);
    expect(offers[0]).toMatchObject({ "@type": "Offer", priceCurrency: "HTG", price: "1500.00", availability: "https://schema.org/InStock" });
    expect(offers[1]).toMatchObject({ "@type": "Offer", priceCurrency: "USD", price: "10.50" });
    expect(JSON.stringify(offers)).not.toMatch(/ratingValue|reviewCount|shipping|aggregateRating/);
  });
  it("maps unavailable products to OutOfStock and low stock to LimitedAvailability", () => {
    expect(productOffers(product({ availability: "out_of_stock" }), null)[0]).toMatchObject({ availability: "https://schema.org/OutOfStock" });
    expect(productOffers(product({ availability: "low_stock" }), null)[0]).toMatchObject({ availability: "https://schema.org/LimitedAvailability" });
  });
  it("uses an AggregateOffer (lowest to highest) when variants carry their own price in a currency, never mixing currencies", () => {
    const p = product({
      variants: [{ id: "v1" }, { id: "v2" }] as Product["variants"],
      offers: [{ currency: "USD", price: { amount: 1000, currency: "USD" }, pricing: {} as never, minOrderQty: 1, hasWholesale: false, variantPrices: { v1: { amount: 1000, currency: "USD" }, v2: { amount: 1300, currency: "USD" } } }],
    });
    expect(productOffers(p, null)[0]).toMatchObject({ "@type": "AggregateOffer", priceCurrency: "USD", lowPrice: "10.00", highPrice: "13.00", offerCount: 2 });
  });
  it("builds a Product from real data only: no placeholder image, no invented fields", () => {
    const j = productJsonLd(product(), "fr", ORIGIN);
    expect(j).toMatchObject({ "@type": "Product", name: "Tee-shirt", sku: "TS-1", brand: { "@type": "Brand", name: "Marque" }, url: `${ORIGIN}/fr/products/tee-shirt`, image: ["https://img.example/a.jpg"] });
    expect(Object.keys(j).sort()).toEqual(["@context", "@type", "brand", "category", "description", "image", "name", "offers", "sku", "url"]);
    const bare = productJsonLd(product({ sku: "", brand: undefined, images: [{ src: "/sample/placeholder.svg", alt: "p" }], description: [] }), "fr", null);
    expect(bare).not.toHaveProperty("image");
    expect(bare).not.toHaveProperty("sku");
    expect(bare).not.toHaveProperty("brand");
    expect(bare).not.toHaveProperty("url");
  });
  it("describes the organization and the site with only configured data", () => {
    expect(organizationJsonLd(ORIGIN)).toEqual({ "@context": "https://schema.org", "@type": "Organization", name: "Ana Dépôt", url: ORIGIN });
    const site = websiteJsonLd("fr", ORIGIN);
    expect(site).toMatchObject({ "@type": "WebSite", inLanguage: "fr", url: `${ORIGIN}/fr` });
    expect(JSON.stringify(site)).toContain("/fr/search?q={search_term_string}");
    expect(JSON.stringify(organizationJsonLd(null))).not.toContain("url");
  });
  it("numbers breadcrumb positions and links every crumb that has a path", () => {
    const b = breadcrumbJsonLd("fr", [{ name: "Accueil", path: "/" }, { name: "Boutique", path: "/products" }, { name: "X" }], ORIGIN) as { itemListElement: Record<string, unknown>[] };
    expect(b.itemListElement.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(b.itemListElement[0].item).toBe(`${ORIGIN}/fr`);
    expect(b.itemListElement[2]).not.toHaveProperty("item");
  });
});

describe("private paths (robots.txt)", () => {
  it("keeps account, auth, reservation, cart, search and payment pages out of crawling", () => {
    for (const p of ["/admin", "/account", "/auth", "/reserve", "/reservations", "/cart", "/search", "/payment", "/embed"]) expect(PRIVATE_PATHS).toContain(p);
  });
});

describe("sitemap", () => {
  const source = { categories: [{ slug: "maison" }], products: [{ slug: "tee-shirt" }] };
  it("lists public pages in both languages with hreflang alternates and no private pages", () => {
    const entries = buildSitemap(source, ORIGIN);
    const urls = entries.map((e) => e.url);
    expect(urls).toContain(`${ORIGIN}/fr`);
    expect(urls).toContain(`${ORIGIN}/ht/products/tee-shirt`);
    expect(urls).toContain(`${ORIGIN}/fr/categories/maison`);
    expect(urls).toContain(`${ORIGIN}/fr/info/how-it-works`);
    expect(urls.some((u) => /\/(admin|account|auth|cart|search|reserve|reservations|payment)(\/|$)/.test(u))).toBe(false);
    expect(urls).toContain(`${ORIGIN}/fr/info/terms`);
    expect(urls).toContain(`${ORIGIN}/ht/info/privacy`);
    expect(urls).toContain(`${ORIGIN}/fr/info/returns`);
    expect(urls).toContain(`${ORIGIN}/fr/info/reservation-policy`);
    expect(urls).toContain(`${ORIGIN}/fr/info/cookies`);
    expect(urls.some((u) => u.includes("?"))).toBe(false);
    const product = entries.find((e) => e.url === `${ORIGIN}/fr/products/tee-shirt`);
    expect(product?.alternates?.languages).toMatchObject({ fr: `${ORIGIN}/fr/products/tee-shirt`, ht: `${ORIGIN}/ht/products/tee-shirt` });
    expect(product).not.toHaveProperty("lastModified");
  });
  it("is empty without a site origin instead of listing relative URLs", () => expect(buildSitemap(source, null)).toEqual([]));
});
