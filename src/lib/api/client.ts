import { browserApiBaseUrl } from "./base-url";
import { type ApiClientOptions, createApiClient } from "./http";
import { getBrowserClient } from "@/lib/auth/supabase-browser";

/** Browser-only API clients. Business API requests are made directly to Spring Boot from the browser. */
export function browserApiClient(options: Partial<ApiClientOptions> = {}) {
  const baseUrl = browserApiBaseUrl();
  if (!baseUrl) return null;
  return createApiClient({
    baseUrl,
    getAccessToken: async () => {
      const client = getBrowserClient();
      if (!client) return null;
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    },
    ...options,
  });
}

/**
 * Public reads (catalog, pickup, tracking lookup) carry NO token on purpose: the API answers 401 to a present-but-expired bearer token even on a
 * public endpoint, and a guest-readable page must keep working whatever state the session is in.
 */
export function anonymousApiClient(options: Partial<ApiClientOptions> = {}) {
  const baseUrl = browserApiBaseUrl();
  if (!baseUrl) return null;
  return createApiClient({ baseUrl, ...options });
}
