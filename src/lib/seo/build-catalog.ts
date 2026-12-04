import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { parseApiOrigin } from "../api/origin";
import { type SitemapSource, buildSitemap } from "./sitemap";
import { siteOrigin } from "./site";

/**
 * BUILD-TIME ONLY: reads the PUBLIC catalog (no token) so `next build` can write product and category URLs into the static `sitemap.xml`. Nothing here is
 * shipped to the browser or runs after deployment. The sitemap is therefore a snapshot: a catalog change reaches it at the next build (docs/seo.md).
 *
 * `node:http` rather than `fetch` on purpose: `fetch` inside `next build` goes through Next's data cache, which survives between builds and would freeze the catalog.
 */
export type GetJson = (url: string) => Promise<unknown>;

const TIMEOUT_MS = 15_000;
const ATTEMPTS = 3;
const PAGE_SIZE = 100;
/** The sitemap protocol's limit for one file. */
const MAX_URLS = 50_000;

function getOnce(url: string): Promise<unknown> {
  const send = url.startsWith("https:") ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = send(url, { method: "GET", headers: { Accept: "application/json" }, timeout: TIMEOUT_MS }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("error", reject);
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch {
          reject(new Error("the answer is not JSON"));
        }
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

export const getJson = (pause = (attempt: number) => new Promise<void>((r) => setTimeout(r, 1000 * attempt)), once: GetJson = getOnce): GetJson => async (url) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await once(url);
    } catch (error) {
      if (attempt >= ATTEMPTS) throw new Error(`GET ${new URL(url).pathname} failed after ${ATTEMPTS} attempts: ${(error as Error).message}`);
      await pause(attempt);
    }
  }
};

const slugOf = (item: unknown): { slug: string } => {
  const slug = (item as { slug?: unknown } | null)?.slug;
  if (typeof slug !== "string" || !slug) throw new Error("the catalog answered an item without a slug");
  return { slug };
};

/** Every published product and active category. Any failed or unexpected answer throws: a partial list is never mistaken for the whole catalog. */
export async function loadCatalogSlugs(apiOrigin: string, get: GetJson = getJson()): Promise<SitemapSource> {
  const categories = await get(`${apiOrigin}/api/v1/categories`);
  if (!Array.isArray(categories)) throw new Error("the categories answer is not a list");
  const products: { slug: string }[] = [];
  for (let page = 0; ; page++) {
    const body = (await get(`${apiOrigin}/api/v1/products?page=${page}&size=${PAGE_SIZE}`)) as { items?: unknown; totalPages?: unknown } | null;
    if (!body || !Array.isArray(body.items) || typeof body.totalPages !== "number") throw new Error("the products answer is not a page");
    products.push(...body.items.map(slugOf));
    if (products.length * 2 > MAX_URLS) throw new Error(`more than ${MAX_URLS} sitemap URLs: the sitemap must be split`);
    if (page + 1 >= body.totalPages) break;
  }
  return { categories: categories.map(slugOf), products };
}

/**
 * The sitemap of this build. Without a public site origin there is none (nothing is fetched). With one, the catalog must be readable at
 * `NEXT_PUBLIC_API_BASE_URL`, otherwise the build FAILS and the previous deployment stays live; `SITEMAP_ALLOW_PARTIAL=true` accepts a sitemap of the
 * fixed pages only (`next dev` always does).
 */
export async function sitemapForBuild(env: Record<string, string | undefined> = process.env, get?: GetJson, warn: (message: string) => void = console.warn) {
  const origin = siteOrigin(env);
  if (!origin) return [];
  let source: SitemapSource = { categories: [], products: [] };
  try {
    const api = parseApiOrigin(env.NEXT_PUBLIC_API_BASE_URL);
    if (!api) throw new Error("NEXT_PUBLIC_API_BASE_URL is not set");
    source = await loadCatalogSlugs(api, get);
  } catch (error) {
    const reason = (error as Error).message;
    if (env.NODE_ENV !== "development" && !/^(1|true|yes)$/i.test(env.SITEMAP_ALLOW_PARTIAL?.trim() ?? "")) {
      throw new Error(`Refusing to build: the sitemap needs the public catalog and it could not be read (${reason}). Make the API reachable from the build, or set SITEMAP_ALLOW_PARTIAL=true to publish a sitemap without products and categories.`);
    }
    warn(`[seo] sitemap without products and categories: the catalog could not be read (${reason}).`);
  }
  return buildSitemap(source, origin);
}
