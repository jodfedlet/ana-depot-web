import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authCookieOptions } from "./cookie-options";
import { getSupabaseConfig } from "./config";

let client: SupabaseClient | null = null;

/**
 * The single browser-side Supabase client (official `@supabase/ssr`). Its session lives in cookies, not localStorage,
 * and refresh tokens are rotated by Supabase. Returns null when authentication is not configured.
 */
export function getBrowserClient(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config) return null;
  // `detectSessionInUrl: false`: the callback page alone exchanges the `?code=` of an e-mail or OAuth round trip. With the library default the client would
  // consume the code (and its verifier) while starting up, and the callback's own exchange would then fail.
  client ??= createBrowserClient(config.url, config.anonKey, { cookieOptions: authCookieOptions(), auth: { detectSessionInUrl: false } });
  return client;
}
