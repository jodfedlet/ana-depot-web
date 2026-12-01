import "server-only";
import { unstable_cache } from "next/cache";
import type { CatalogQuery } from "../catalog-types";
import { DEFAULT_PAGE_SIZE } from "../catalog-query";
import { serverApiBaseUrl } from "./base-url";
import type { CategoryDto, PageDto, ProductDto } from "./dto";
import { toApiQuery } from "./public";
import { correlationIdFrom, CORRELATION_HEADER, isValidCorrelationId } from "@/lib/observability/correlation";
import { logger, routeOf } from "@/lib/observability/logger";

/**
 * Server-side reads of the PUBLIC catalog (no token, no cookies), used to render product, category and listing pages on the server so crawlers and slow phones get real HTML.
 * The API stays the single source of truth: these functions only fetch and cache its answers.
 *
 * Caching: every answer is cached for 60 s with `unstable_cache` (the data cache, tagged `catalog`) and the pages that use it are ISR pages that regenerate every 60 s. `POST /api/revalidate-catalog`
 * (staff only) marks the tag stale after a catalog change (stale-while-revalidate), so a published/edited product shows on the storefront from the second visit on instead of after the window.
 * A failure of the API is never cached (the function throws). This is the classic App Router caching model on purpose: the Next.js 16 `"use cache"` / Cache Components model is not
 * supported on Cloudflare Workers by OpenNext and broke the storefront there (docs/cloudflare-deployment.md, section 6), so `cacheComponents` stays off (next.config.ts).
 *  - 404 -> `{ status: "missing" }` (a real 404 page: unknown, draft and inactive products are indistinguishable by design).
 *  - API not configured -> `{ status: "unconfigured" }` (the page falls back to loading in the browser, which reports the configuration problem).
 *  - Any other failure throws: the page answers 5xx, never a soft 404, and nothing wrong is cached.
 */
export type Loaded<T> = { status: "ok"; data: T } | { status: "missing" } | { status: "unconfigured" };

export const CATALOG_TAG = "catalog";
const TIMEOUT_MS = 8000;

type CachedAnswer = { status: "ok"; body: unknown } | { status: "missing" } | { status: "unconfigured" };

async function problemCode(response: Response): Promise<string | undefined> {
  if (!response.headers.get("content-type")?.includes("json")) return undefined;
  try {
    const body: unknown = await response.clone().json();
    if (typeof body === "object" && body !== null && "code" in body && typeof body.code === "string") return body.code;
  } catch {
    return undefined;
  }
  return undefined;
}

async function fetchAnswer(path: string): Promise<CachedAnswer> {
  const base = serverApiBaseUrl();
  if (!base) return { status: "unconfigured" };
  const cid = correlationIdFrom(undefined);
  const headers: Record<string, string> = { Accept: "application/json", [CORRELATION_HEADER]: cid };
  const serverToken = process.env.ANA_SERVER_RATE_LIMIT_TOKEN;
  if (serverToken) headers["X-Ana-Server-Token"] = serverToken;
  const upstreamOrigin = (() => { try { return new URL(base).origin; } catch { return "invalid-url"; } })();
  const upstreamUrl = `${upstreamOrigin}${routeOf(path)}`;
  const started = Date.now();
  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}${path}`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    const responseCid = res.headers.get(CORRELATION_HEADER);
    const echoedCid = isValidCorrelationId(responseCid) ? responseCid : cid;
    const fields = { method: "GET", path: routeOf(path), upstreamUrl, cid: echoedCid, status: res.status, durationMs: Date.now() - started };
    if (res.status === 404) {
      logger.info("api", "api.server.catalog.completed", fields);
      return { status: "missing" };
    }
    if (!res.ok) {
      logger.error("api", "api.server.catalog.response_error", { ...fields, code: await problemCode(res) ?? `http_${res.status}` });
      throw new Error(`catalog_fetch_failed:${res.status}`);
    }
    try {
      const body: unknown = await res.json();
      logger.info("api", "api.server.catalog.completed", fields);
      return { status: "ok", body };
    } catch {
      logger.error("api", "api.server.catalog.invalid_response", { ...fields, code: "invalid_response" });
      throw new Error("catalog_response_invalid_format");
    }
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith("catalog_fetch_failed:") || error.message === "catalog_response_invalid_format")) throw error;
    const timedOut = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
    logger.error("api", "api.server.catalog.unreachable", {
      method: "GET",
      path: routeOf(path),
      upstreamUrl,
      cid,
      status: timedOut ? 504 : 502,
      durationMs: Date.now() - started,
      code: timedOut ? "timeout" : "network_error",
      cause: error instanceof Error ? error.name : "unknown",
    });
    throw error;
  }
}

const cachedGet = (path: string): Promise<CachedAnswer> => unstable_cache(() => fetchAnswer(path), ["catalog", path], { revalidate: 60, tags: [CATALOG_TAG] })();

async function get<T>(path: string): Promise<Loaded<T>> {
  const r = await cachedGet(path);
  return r.status === "ok" ? { status: "ok", data: r.body as T } : r;
}

const qs = (params: Record<string, string | number | boolean | string[] | undefined>): string => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    for (const item of Array.isArray(v) ? v : [v]) sp.append(k, String(item));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const loadCategories = () => get<CategoryDto[]>("/api/v1/categories");
export const loadCategory = (slug: string) => get<CategoryDto>(`/api/v1/categories/${encodeURIComponent(slug)}`);
export const loadProductBySlug = (slug: string) => get<ProductDto>(`/api/v1/products/${encodeURIComponent(slug)}`);
export const loadProductPage = (query: CatalogQuery, size: number = DEFAULT_PAGE_SIZE) =>
  get<PageDto<ProductDto>>(`/api/v1/products${qs(toApiQuery({ ...query, q: undefined }, size))}`);

/** Every public product and category (paged, 100 per request): for the sitemap. A failed page throws, so a partial sitemap is never published as complete. */
export async function loadAllPublic(): Promise<Loaded<{ categories: CategoryDto[]; products: ProductDto[] }>> {
  const categories = await loadCategories();
  if (categories.status !== "ok") return categories;
  const products: ProductDto[] = [];
  for (let page = 0; ; page++) {
    const r = await get<PageDto<ProductDto>>(`/api/v1/products${qs({ page, size: 100 })}`);
    if (r.status !== "ok") return r.status === "unconfigured" ? r : { status: "ok", data: { categories: categories.data, products } };
    products.push(...r.data.items);
    if (page + 1 >= r.data.totalPages) break;
  }
  return { status: "ok", data: { categories: categories.data, products } };
}
