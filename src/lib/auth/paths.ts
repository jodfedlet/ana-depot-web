/** The one place the authentication URLs are built: no page assembles them by hand, and none carries a language. */
export const LOGIN_PATH = "/auth/login";
export const CALLBACK_PATH = "/auth/callback";

/** The sign-in page, returning afterwards to `next` (an in-app path with its query: the page the person asked for). */
export function loginPath(next: string, status?: "expired"): string {
  const query = new URLSearchParams({ ...(status ? { status } : {}), next });
  return `${LOGIN_PATH}?${query.toString()}`;
}

/** The absolute URL Supabase sends the browser back to (OAuth, sign-up verification, password recovery). */
export function authCallbackUrl(origin: string, next: string): string {
  return `${origin}${CALLBACK_PATH}?next=${encodeURIComponent(next)}`;
}
