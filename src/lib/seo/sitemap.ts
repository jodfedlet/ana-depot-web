import { infoPages } from "@/config/site";
import { absoluteUrl } from "./site";

/** What the sitemap needs from the API: only PUBLIC (published, active) products and categories ever reach this module, because that is all the public API returns. */
export interface SitemapSource {
  categories: { slug: string }[];
  products: { slug: string }[];
}

export interface SitemapEntry { url: string }

/**
 * One entry per public page (one URL serves every language). Included: home, catalog, category landing pages, product pages and information pages.
 * Excluded on purpose: cart, search, reservation, tracking, account, auth and administration (private/utility pages), and any filtered/sorted/paged variant of the catalog
 * (they canonicalize to the base listing). `lastModified` is omitted: the public API does not expose a modification date and a guessed one would mislead crawlers.
 * Written to dist/sitemap.xml at build time (vite/prerender-entry.ts).
 */
export function buildSitemap(source: SitemapSource, origin: string | null): SitemapEntry[] {
  if (!origin) return [];
  const paths = [
    "/",
    "/products",
    "/categories",
    ...Object.keys(infoPages).map((slug) => `/info/${slug}`),
    ...source.categories.map((c) => `/categories/${c.slug}`),
    ...source.products.map((p) => `/products/${p.slug}`),
  ];
  return paths.map((path) => ({ url: absoluteUrl(path, origin) as string }));
}
