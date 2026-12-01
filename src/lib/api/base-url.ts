import { ApiError } from "./http";
import { logger } from "@/lib/observability/logger";

/**
 * Where the Ana Dépôt API lives, for the two places that call it:
 *  - SERVER code (Server Components / route handlers: the admin gate asking `GET /api/v1/me`) uses `API_BASE_URL` when set
 *    (e.g. an internal service URL), otherwise the public one.
 *  - BROWSER code (the typed API client in `http.ts`, later screens) can only see `NEXT_PUBLIC_API_BASE_URL`.
 * Both are plain base URLs without a trailing path; the access token always comes from the Supabase session and is never logged.
 * `NEXT_PUBLIC_*` must be referenced literally so Next inlines it into the browser bundle.
 */
export function serverApiBaseUrl(): string | undefined {
  return process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || undefined;
}

export function browserApiBaseUrl(): string | undefined {
  return process.env.NEXT_PUBLIC_API_BASE_URL || undefined;
}

let reportedMissing = false;
/**
 * The error every data call throws when the BROWSER bundle has no API address. Unlike the server (which may read the runtime-only `API_BASE_URL`), the browser only knows
 * `NEXT_PUBLIC_API_BASE_URL`, which is inlined at BUILD time. This is the failure behind "Impossible de charger cette page / La boutique n'est pas encore reliée à son serveur" when the
 * page itself loads fine (HTTP 200) and the admin gate passes: nothing is sent to the API at all, so the Network panel shows no API request. It is logged once, with the remedy.
 */
export function apiNotConfigured(): ApiError {
  if (!reportedMissing) {
    reportedMissing = true;
    logger.error("api", "api.config.missing_base_url", {
      code: "api_not_configured",
      where: typeof window === "undefined" ? "server" : "browser",
      hint: "NEXT_PUBLIC_API_BASE_URL is empty in this build, so the browser cannot call the API (no request is sent). It is inlined at BUILD time: a server-only/runtime API_BASE_URL does not reach the browser. Set it where the build runs and rebuild.",
    });
  }
  return new ApiError({ status: 0, code: "api_not_configured" });
}
