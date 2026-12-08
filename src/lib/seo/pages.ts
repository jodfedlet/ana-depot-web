/**
 * The head of the data-driven public pages, built from API data ONLY. One implementation for both the build-time prerenderer (vite/prerender-entry.ts, static HTML
 * for crawlers without JavaScript) and the running app (`<Seo level={2}>` once the API answered), so the two can never disagree.
 */
import type { Locale } from "../../i18n/config";
import type { TFunction } from "../../i18n/types";
import { PLACEHOLDER_IMAGE } from "../api/map-catalog";
import type { Product } from "../catalog-types";
import type { PageSeo } from "./head";
import { breadcrumbJsonLd, productJsonLd } from "./jsonld";
import { plainSnippet } from "./text";

/** A real, absolute https image (never the placeholder): social cards need an absolute URL, and a placeholder card is worse than none. */
const shareable = (src: string | undefined | null) => (src && src !== PLACEHOLDER_IMAGE && /^https:\/\//.test(src) ? src : undefined);

export function productPageSeo(product: Product, locale: Locale, t: TFunction, origin: string | null): Omit<PageSeo, "locale"> {
  return {
    path: `/products/${product.slug}`,
    title: product.name,
    description: plainSnippet(product.description.join(" ")) || t("site.description"),
    image: product.images.map((i) => shareable(i.src)).find(Boolean),
    ogType: "product",
    jsonLd: [
      productJsonLd(product, locale, origin),
      breadcrumbJsonLd(locale, [
        { name: t("catalog.home"), path: "/" },
        { name: t("catalog.shop"), path: "/products" },
        ...(product.categoryName ? [{ name: product.categoryName, path: `/categories/${product.categorySlug}` }] : []),
        { name: product.name },
      ], origin),
    ],
  };
}

export function categoryPageSeo(category: { slug: string; name: string; description?: string; image?: string | null }, locale: Locale, t: TFunction, origin: string | null): Omit<PageSeo, "locale"> {
  return {
    path: `/categories/${category.slug}`,
    title: category.name || t("catalog.shop"),
    description: plainSnippet(category.description) || t("site.description"),
    image: shareable(category.image),
    jsonLd: [breadcrumbJsonLd(locale, [{ name: t("catalog.home"), path: "/" }, { name: t("catalog.shop"), path: "/products" }, { name: category.name }], origin)],
  };
}
