import { ApiError } from "./http";
import { parseApiOrigin } from "./origin";
import { logger } from "@/lib/observability/logger";

/**
 * The public API origin is inlined into the browser bundle at build time. Browser code calls Spring Boot directly;
 * the Next.js server never calls the business API.
 */
export function browserApiBaseUrl(): string | undefined {
  return parseApiOrigin(process.env.NEXT_PUBLIC_API_BASE_URL);
}

/**
 * Keep missing or invalid public build configuration on the same safe diagnostic path.
 */
export function apiNotConfigured(): ApiError {
  logger.error("api", "api.config.public_base_url_unavailable", { code: "api_not_configured", variable: "NEXT_PUBLIC_API_BASE_URL" });
  return new ApiError({ status: 503, code: "api_not_configured" });
}
