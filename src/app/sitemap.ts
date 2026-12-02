import type { MetadataRoute } from "next";
import { buildSitemap } from "@/lib/seo/sitemap";
import { siteOrigin } from "@/lib/seo/site";

/**
 * Business data is not fetched by the Next.js server, so the sitemap contains stable storefront and information pages only.
 * Product and category URLs are omitted until a catalog sitemap can be generated without server-side API requests.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return buildSitemap({ categories: [], products: [] }, siteOrigin());
}
