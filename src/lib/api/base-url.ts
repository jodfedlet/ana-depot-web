import { ApiError, SAME_ORIGIN_API_BASE } from "./http";
import { logger } from "@/lib/observability/logger";

/**
 * Where the Ana Dépôt API lives, for the two places that call it:
 *  - SERVER code (Server Components and the same-origin API proxy) uses the runtime-only `API_BASE_URL`.
 *  - BROWSER code always calls the same-origin `/api/v1/**` proxy; the proxy and Server Components share `API_BASE_URL`.
 * Both are plain base URLs without a trailing path; the access token always comes from the Supabase session and is never logged.
 */
export function serverApiBaseUrl(): string | undefined {
  return process.env.API_BASE_URL || undefined;
}

export function browserApiBaseUrl(): string {
  return SAME_ORIGIN_API_BASE;
}

/**
 * The proxy reports missing runtime configuration using the same stable problem code. This fallback remains for
 * defensive call sites that cannot construct a client.
 */
export function apiNotConfigured(): ApiError {
  logger.error("api", "api.config.missing_base_url", { code: "api_not_configured" });
  return new ApiError({ status: 503, code: "api_not_configured" });
}
