export type RequestClass = "bypass" | "shell" | "static" | "page" | "private-page" | "image" | "api";
export type CacheKind = "shell" | "static" | "pages" | "images" | "api";

export interface ClassifyInput {
  url: string;
  method: string;
  mode?: string;
  destination?: string;
  hasAuthorization?: boolean;
  hasRange?: boolean;
  origin: string;
  assetOrigins?: string[];
  /** The origin of VITE_API_BASE_URL: only its public catalog paths may be kept (class "api"). */
  apiOrigin?: string;
}
export interface CacheableInput {
  kind: RequestClass;
  status: number;
  type: string;
  redirected?: boolean;
  cacheControl?: string | null;
  contentType?: string | null;
}

export const SHELL_FILES: string[];
export const LOCALES: string[];
export const KINDS: CacheKind[];
export const PRIVATE_KINDS: CacheKind[];
export const MAX_ENTRIES: Record<CacheKind, number>;
export const NETWORK_TIMEOUT_MS: number;
export const CATALOG_MAX_AGE_MS: number;
export const CACHED_AT_HEADER: string;
export function cacheName(version: string, kind: CacheKind): string;
export function isObsoleteCache(name: string, version: string): boolean;
export function localeOf(pathname: string): string | null;
export function isPrivatePath(pathname: string): boolean;
export function isPublicPage(pathname: string): boolean;
export function isCatalogPath(pathname: string): boolean;
export function classify(input: ClassifyInput): RequestClass;
export function isCacheable(input: CacheableInput): boolean;
export function catalogFreshness(cachedAt: number | string | null, now: number): "stale" | "expired";
export function catalogKeysForPage(pageUrl: string, apiOrigin?: string | null): string[];
export function keyOf(url: string): string;
export function fallbackKeys(url: string, acceptLanguage?: string | null): string[];
export function extractStaticUrls(html: string): string[];
export function purgeNames(version: string): string[];
