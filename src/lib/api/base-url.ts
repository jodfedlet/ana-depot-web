import { ApiError } from "./http";
import { appEnv } from "@/core/config/env";
import { logger } from "@/lib/observability/logger";

/**
 * The Spring Boot API origin of this build (`VITE_API_BASE_URL`, validated by src/core/config/env.ts). Browser code calls it DIRECTLY with absolute URLs.
 * There is no fallback to the page's origin and no relative URL: an invalid configuration yields `undefined` and every call fails with `api_not_configured`.
 */
export function browserApiBaseUrl(): string | undefined {
  return appEnv().apiBaseUrl;
}

/**
 * Keep missing or invalid public build configuration on the same safe diagnostic path.
 */
export function apiNotConfigured(): ApiError {
  logger.error("api", "api.config.public_base_url_unavailable", { code: "api_not_configured", variable: "VITE_API_BASE_URL" });
  return new ApiError({ status: 503, code: "api_not_configured" });
}
