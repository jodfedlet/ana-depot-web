import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authCookieOptions } from "./cookie-options";
import { getSupabaseConfig } from "./config";

let client: SupabaseClient | null = null;

/**
 * The single browser-side Supabase client (official `@supabase/ssr` browser client, PKCE flow). Its session lives in first-party cookies managed by
 * Supabase's own storage adapter (unchanged from the previous release, so existing sessions keep working) — not in a custom store — and Supabase rotates
 * refresh tokens and refreshes the access token automatically while the tab is open. Returns null when authentication is not configured.
 *
 * `detectSessionInUrl: false`: a `?code=` is exchanged ONLY by the /auth/callback screen (lib/auth/callback.ts), explicitly, exactly once. Letting every page
 * auto-exchange it would race with that screen and turn an unrelated `code` query parameter into an auth attempt.
 */
export function getBrowserClient(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config) return null;
  client ??= createBrowserClient(config.url, config.anonKey, { cookieOptions: authCookieOptions(), auth: { detectSessionInUrl: false } });
  return client;
}
