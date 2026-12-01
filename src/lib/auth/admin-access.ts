import { canAccessAdmin } from "./authorization";
import type { Me, MeResult } from "./me";

export type AdminAccess =
  | { state: "not_configured" }
  | { state: "unauthenticated" }
  | { state: "session_invalid" }
  | { state: "backend_unreachable"; email: string }
  | { state: "forbidden"; email: string; userId: string }
  | { state: "mfa_required"; me: Me }
  /** Staff, and the server can reach the API, but THIS BUILD has no public API address: every browser data call would fail before being sent (see `apiNotConfigured`). */
  | { state: "browser_api_missing"; me: Me }
  | { state: "allowed"; me: Me };

export interface AccessDeps {
  configured: boolean;
  /** Verified identity from the auth provider (token validated by Supabase), or null. */
  getVerifiedUser: () => Promise<{ id: string; email: string } | null>;
  /** True when the request carries an auth cookie at all (so a failed verification means "expired", not "never signed in"). */
  hadSession?: () => boolean;
  getAccessToken: () => Promise<string | null>;
  fetchMe: (accessToken: string) => Promise<MeResult>;
  /** Whether the browser bundle knows where the API is (`NEXT_PUBLIC_API_BASE_URL`, inlined at build). Omitted = assume yes. */
  browserApiConfigured?: boolean;
}

/**
 * Decision procedure for protected admin pages. Deny by default: only a verified session whose backend profile says
 * `staff: true` is "allowed". Every failure mode has its own state so the UI can tell the person what happened
 * without revealing anything about the admin area.
 */
export async function resolveAdminAccess(deps: AccessDeps): Promise<AdminAccess> {
  if (!deps.configured) return { state: "not_configured" };
  const user = await deps.getVerifiedUser();
  if (!user) return deps.hadSession?.() ? { state: "session_invalid" } : { state: "unauthenticated" };
  const token = await deps.getAccessToken();
  if (!token) return { state: "session_invalid" };
  const result = await deps.fetchMe(token);
  if (result.kind === "unauthorized") return { state: "session_invalid" };
  if (result.kind === "unreachable") return { state: "backend_unreachable", email: user.email };
  if (result.me.userId !== user.id) return { state: "session_invalid" }; // token and profile must describe the same person
  if (canAccessAdmin(result.me)) return deps.browserApiConfigured === false ? { state: "browser_api_missing", me: result.me } : { state: "allowed", me: result.me };
  return result.me.mfaRequired ? { state: "mfa_required", me: result.me } : { state: "forbidden", email: user.email, userId: user.id };
}
