import type { EmailOtpType, SupabaseClient } from "@supabase/supabase-js";
import { safeNextPath } from "@/lib/safe-next-path";

/**
 * Landing point of the links Supabase e-mails (sign-up verification, password recovery) and of the OAuth redirect: exchanges the one-time `code` (PKCE) or
 * `token_hash` for a session (stored by Supabase's cookie storage), then returns the LOCALE-LESS path to continue to. This is the browser version of the
 * previous server route (`app/[locale]/auth/callback/route.ts`, which did the work of the Supabase UI blocks' `auth/confirm` and `auth/oauth` routes), with the same
 * decisions: an OAuth failure or cancellation (`?error=access_denied`, no `code`) or a rejected `code` ends on /auth/error?reason=oauth, a failed recovery link on
 * ?reason=reset, any other failure on ?reason=verify. Never a success that Supabase did not confirm.
 *
 * The exchange of one code/token is performed ONCE per page load whatever happens to the component (React StrictMode runs effects twice in development, a
 * remount may happen): a second exchange of the same one-time code would fail and send the person to the error page after a success.
 */
const inflight = new Map<string, Promise<string>>();

export function completeAuthCallback(search: URLSearchParams, origin: string, client: SupabaseClient | null): Promise<string> {
  const key = search.toString();
  let pending = inflight.get(key);
  if (!pending) {
    pending = run(search, origin, client);
    inflight.set(key, pending);
  }
  return pending;
}

async function run(search: URLSearchParams, origin: string, client: SupabaseClient | null): Promise<string> {
  const next = safeNextPath(search.get("next"), "/account", origin);
  // The e-mailed links carry `token_hash` (see the templates); an OAuth round trip comes back with `code` (success) or `error`/`error_code` (cancelled or failed at the provider).
  const isOAuth = !search.has("token_hash") && (search.has("code") || search.has("error") || search.has("error_code"));
  const failure = `/auth/error?reason=${next.startsWith("/auth/update-password") ? "reset" : isOAuth ? "oauth" : "verify"}`;
  if (!client) return failure;
  const code = search.get("code");
  const tokenHash = search.get("token_hash");
  const type = search.get("type") as EmailOtpType | null;
  let error: unknown = new Error("missing_params");
  try {
    if (code) ({ error } = await client.auth.exchangeCodeForSession(code));
    else if (tokenHash && type) ({ error } = await client.auth.verifyOtp({ type, token_hash: tokenHash }));
  } catch (e) {
    error = e;
  }
  return error ? failure : next;
}

/** Test hook. */
export const resetAuthCallbackForTests = () => inflight.clear();
