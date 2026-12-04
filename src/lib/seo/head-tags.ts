import { siteConfig } from "@/config/site";
import { type Locale, locales } from "@/i18n/config";
import type { CategoryDto } from "@/lib/api/dto";
import { PLACEHOLDER_IMAGE, toCategory } from "@/lib/api/map-catalog";
import type { Product } from "@/lib/catalog-types";
import type { TFunction } from "@/i18n/types";
import { breadcrumbJsonLd, jsonLdString, productJsonLd } from "./jsonld";
import { type PageSeo, pageMetadata } from "./metadata";
import { absoluteUrl, languageAlternates } from "./site";
import { plainSnippet } from "./text";

/**
 * The `<head>` of a product or category page. Their records are only known in the browser (the static export holds one shell per route), so what the page
 * says about itself is built here from the API's answer and applied to the document (`use-page-head.ts`). Crawlers that run JavaScript see it; link
 * previews that read only the static HTML see the shell's generic title.
 */
export interface HeadTag {
  tag: "meta" | "link" | "script";
  /** Identifies the tag among others of its kind: an existing one with the same selector is updated rather than duplicated. */
  selector?: string;
  attrs: Record<string, string>;
  text?: string;
}
export interface PageHead { title?: string; tags: HeadTag[] }

const meta = (attribute: "name" | "property", key: string, content: string, repeatable = false): HeadTag => ({ tag: "meta", ...(repeatable ? {} : { selector: `meta[${attribute}="${key}"]` }), attrs: { [attribute]: key, content } });
const jsonLdTag = (data: Record<string, unknown>): HeadTag => ({ tag: "script", attrs: { type: "application/ld+json" }, text: jsonLdString(data) });

function pageTags(seo: PageSeo, origin: string | null): PageHead {
  const m = pageMetadata(seo, origin);
  const url = absoluteUrl(seo.locale, seo.path, origin);
  const languages = languageAlternates(seo.path, origin);
  const og = m.openGraph as { type: string; locale: string; alternateLocale: string[] };
  return {
    title: `${seo.title} · ${siteConfig.name}`,
    tags: [
      ...(seo.description ? [meta("name", "description", seo.description)] : []),
      ...(url ? [{ tag: "link" as const, selector: 'link[rel="canonical"]', attrs: { rel: "canonical", href: url } }] : []),
      ...Object.entries(languages ?? {}).map(([lang, href]) => ({ tag: "link" as const, selector: `link[rel="alternate"][hreflang="${lang}"]`, attrs: { rel: "alternate", hreflang: lang, href } })),
      meta("property", "og:type", og.type),
      meta("property", "og:site_name", siteConfig.name),
      meta("property", "og:title", seo.title),
      ...(seo.description ? [meta("property", "og:description", seo.description)] : []),
      meta("property", "og:locale", og.locale),
      ...og.alternateLocale.slice(0, locales.length).map((l) => meta("property", "og:locale:alternate", l, true)),
      ...(url ? [meta("property", "og:url", url)] : []),
      ...(seo.image ? [meta("property", "og:image", seo.image)] : []),
      meta("name", "twitter:card", seo.image ? "summary_large_image" : "summary"),
      meta("name", "twitter:title", seo.title),
      ...(seo.description ? [meta("name", "twitter:description", seo.description)] : []),
      ...(seo.image ? [meta("name", "twitter:image", seo.image)] : []),
    ],
  };
}

/** A product or category the API says does not exist: kept out of search results. */
export const missingHead = (): PageHead => ({ tags: [meta("name", "robots", "noindex, nofollow")] });

export function productHead(product: Product, locale: Locale, t: TFunction, origin: string | null): PageHead {
  const description = plainSnippet(product.description.join(" "), 160)
    || (product.categoryName ? t("seo.productInCategoryDescription", { name: product.name, category: product.categoryName }) : t("seo.productDescription", { name: product.name }));
  const image = product.images.find((i) => i.src !== PLACEHOLDER_IMAGE)?.src;
  // The canonical path is the product's own slug, whichever form (slug or id) was requested.
  const head = pageTags({ locale, path: `/products/${product.slug}`, title: product.name, description, image }, origin);
  const crumbs = [
    { name: t("catalog.home"), path: "/" },
    { name: t("catalog.shop"), path: "/products" },
    ...(product.categoryName ? [{ name: product.categoryName, path: `/categories/${product.categorySlug}` }] : []),
    { name: product.name },
  ];
  return { title: head.title, tags: [...head.tags, jsonLdTag(productJsonLd(product, locale, origin)), jsonLdTag(breadcrumbJsonLd(locale, crumbs, origin))] };
}

export function categoryHead(dto: CategoryDto, locale: Locale, t: TFunction, origin: string | null): PageHead {
  const category = toCategory(dto, locale);
  const description = plainSnippet(category.description, 160) || t("seo.categoryDescription", { name: category.name });
  const image = dto.imageUrl && /^https?:\/\//.test(dto.imageUrl) ? category.image.src : undefined;
  const head = pageTags({ locale, path: `/categories/${dto.slug}`, title: category.name, description, image }, origin);
  const crumbs = [{ name: t("catalog.home"), path: "/" }, { name: t("catalog.shop"), path: "/products" }, { name: category.name }];
  return { title: head.title, tags: [...head.tags, jsonLdTag(breadcrumbJsonLd(locale, crumbs, origin))] };
}
