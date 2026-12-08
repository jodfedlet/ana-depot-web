// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "@/i18n/provider";
import { Seo } from "./seo";

const wrap = (node: React.ReactNode) => <I18nProvider locale="fr" messages={{} as never}>{node}</I18nProvider>;
const marked = () => [...document.head.querySelectorAll("[data-seo]")];
const canonical = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute("href");
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute("content");

beforeEach(() => {
  // What the build prerendered into the static HTML: must be REPLACED, never duplicated.
  document.head.innerHTML = '<title data-seo>Prerendered</title><link rel="canonical" href="https://shop.test.example/fr/old" data-seo>';
});

describe("<Seo> head manager", () => {
  it("replaces the prerendered tags: one title, one canonical", () => {
    render(wrap(<Seo path="/products" title="Tous les produits" description="D" />));
    expect(document.title).toBe("Tous les produits · Ana Dépôt");
    expect(document.head.querySelectorAll("title")).toHaveLength(1);
    expect(document.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
    expect(canonical()).toBe("https://shop.test.example/fr/products");
    expect(marked().every((el) => el.hasAttribute("data-seo"))).toBe(true);
  });
  it("the most specific level wins and unmounting restores the one underneath", () => {
    const { rerender } = render(wrap(<><Seo level={0} noindex /><Seo level={2} path="/products/x" title="Produit X" ogType="product" jsonLd={[{ "@type": "Product", name: "</script>X" }]} /></>));
    expect(document.title).toBe("Produit X · Ana Dépôt");
    const ld = document.head.querySelector('script[type="application/ld+json"]');
    expect(ld?.textContent).not.toContain("</script>");
    expect(JSON.parse(ld?.textContent ?? "{}").name).toBe("</script>X");
    rerender(wrap(<Seo level={0} noindex />));
    expect(robots()).toBe("noindex, follow");
    expect(canonical()).toBeUndefined();
  });
  it("private pages are noindex and have no canonical", () => {
    render(wrap(<Seo title="Panier" noindex nofollow />));
    expect(robots()).toBe("noindex, nofollow");
    expect(canonical()).toBeUndefined();
  });
});
