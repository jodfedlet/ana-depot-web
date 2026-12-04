import type { MetadataRoute } from "next";
import { sitemapForBuild } from "@/lib/seo/build-catalog";

export const dynamic = "force-static";

/**
 * Written once, by `next build`: the fixed pages plus every published product and active category the public API lists at that moment
 * (`lib/seo/build-catalog.ts`). Rebuild to pick up catalog changes.
 */
export default function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapForBuild();
}
