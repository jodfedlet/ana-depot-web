import { browserApiBaseUrl, serverApiBaseUrl } from "./base-url";
import { type ApiClientOptions, createApiClient } from "./http";
import { getBrowserClient } from "@/lib/auth/supabase-browser";

/**
 * Ready-made API clients. Which calls are made from where (see docs/authentication.md):
 *  - BROWSER: `browserApiClient()` — calls the same-origin `/api/v1/**` proxy and forwards the current Supabase access token.
 *  - SERVER: `serverApiClient(token)` — uses runtime `API_BASE_URL` with a token the caller already verified.
 */
export function browserApiClient(options: Partial<ApiClientOptions> = {}) {
  const baseUrl = browserApiBaseUrl();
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
  return createApiClient({ baseUrl, ...options });
}

export function serverApiClient(accessToken: string | null, options: Partial<ApiClientOptions> = {}) {
  const baseUrl = serverApiBaseUrl();
  if (!baseUrl) return null;
  return createApiClient({ baseUrl, getAccessToken: async () => accessToken, ...options });
}
