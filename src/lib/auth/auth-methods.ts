import { enabledOAuthProviders } from "./oauth-providers";
import { type SupabaseConfig, getSupabaseConfig } from "./config";

/**
 * Which sign-in methods the Supabase project REALLY offers, read at run time from GoTrue's public settings endpoint
 * (`GET <project url>/auth/v1/settings`, the same document the Supabase dashboard's Sign In / Providers page edits). It answers three questions the screens need:
 * is Google enabled, is the e-mail provider enabled, is account creation open (`disable_signup`). Nothing secret is in it and the publishable key is enough.
 *
 * Why this exists: the Google button used to be shown only when a BUILD variable (`NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS`) said so. Turning Google on in the dashboard
 * therefore changed nothing on the site until somebody also rebuilt it, and nothing said so. The screens now follow the project's real configuration; the variable
 * stays only as a fallback for the moment the settings cannot be read. docs/authentication.md, "Which methods are offered".
 */
export interface AuthSettings {
  googleEnabled: boolean;
  emailEnabled: boolean;
  /** False when the project has "Allow new users to sign up" switched off (GoTrue `disable_signup`). */
  signUpOpen: boolean;
}

/** Strict parser: anything unexpected means "unknown" (null), never a guess in either direction. */
export function parseAuthSettings(body: unknown): AuthSettings | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as { external?: unknown; disable_signup?: unknown };
  if (typeof b.external !== "object" || b.external === null || typeof b.disable_signup !== "boolean") return null;
  const external = b.external as Record<string, unknown>;
  if (typeof external.email !== "boolean" || typeof external.google !== "boolean") return null;
  return { googleEnabled: external.google, emailEnabled: external.email, signUpOpen: !b.disable_signup };
}

export interface FetchSettingsOptions {
  config: SupabaseConfig;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Reads the project's public settings. Any failure (network, timeout, non-200, unexpected body) is `null` = unknown. */
export async function fetchAuthSettings({ config, fetchImpl = fetch, timeoutMs = 3000 }: FetchSettingsOptions): Promise<AuthSettings | null> {
  try {
    const response = await fetchImpl(`${config.url.replace(/\/+$/, "")}/auth/v1/settings`, {
      headers: { apikey: config.anonKey, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok ? parseAuthSettings(await response.json()) : null;
  } catch {
    return null;
  }
}

export interface AuthMethods {
  /** Show "Continue with Google". */
  google: boolean;
  /** Show the e-mail + password forms (sign-in, sign-up, recovery). */
  emailPassword: boolean;
  /** Account creation is open (e-mail sign-up form, and the footer/sign-in invitations to create an account). */
  signUp: boolean;
  /** `supabase` = read from the project just now; `fallback` = the settings could not be read, so the build-time defaults apply. */
  source: "supabase" | "fallback";
}

/**
 * Decision rule (pure, tested). With the project's settings known they are the truth: Google appears exactly when it is enabled in Supabase, and a closed
 * project (`disable_signup`) shows a clear notice instead of a form that Supabase would refuse. With the settings unknown (Supabase unreachable) the screens
 * behave as before: the e-mail forms are offered (their errors are mapped and translated), and Google only if the build variable names it.
 */
export function resolveAuthMethods(settings: AuthSettings | null, fallbackProviders: readonly string[] = enabledOAuthProviders): AuthMethods {
  if (!settings) return { google: fallbackProviders.includes("google"), emailPassword: true, signUp: true, source: "fallback" };
  return { google: settings.googleEnabled, emailPassword: settings.emailEnabled, signUp: settings.emailEnabled && settings.signUpOpen, source: "supabase" };
}

// One read per minute per server instance (a failure is remembered for 15 s so a Supabase outage is not hammered by every page view).
// AUTH_SETTINGS_TTL_SECONDS (server-only, optional) changes the minute; 0 = read on every request (the browser test suites use it).
const DEFAULT_TTL_MS = 60_000;
const FAILURE_TTL_MS = 15_000;
function ttlMs(): { ok: number; failure: number } {
  const raw = process.env.AUTH_SETTINGS_TTL_SECONDS?.trim();
  const seconds = raw === undefined || raw === "" ? NaN : Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return { ok: DEFAULT_TTL_MS, failure: FAILURE_TTL_MS };
  return { ok: seconds * 1000, failure: Math.min(seconds * 1000, FAILURE_TTL_MS) };
}
let cached: { at: number; settings: AuthSettings | null } | null = null;
let warned = false;

/** Server-side: the methods offered on this deployment right now. `null` configuration (auth unavailable) is handled by the caller before this is used. */
export async function getAuthMethods(now: () => number = Date.now): Promise<AuthMethods> {
  const config = getSupabaseConfig();
  if (!config) return resolveAuthMethods(null);
  const t = now();
  const ttl = ttlMs();
  if (!cached || ttl.ok === 0 || t - cached.at > (cached.settings ? ttl.ok : ttl.failure)) {
    const settings = await fetchAuthSettings({ config });
    if (!settings && !warned) {
      warned = true;
      console.error("[auth] The sign-in settings of the Supabase project could not be read (GET /auth/v1/settings); falling back to the build-time defaults (NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS).");
    }
    if (settings) warned = false;
    cached = { at: t, settings };
  }
  return resolveAuthMethods(cached.settings);
}

/** Test hook: forget the remembered answer. */
export function resetAuthMethodsCache(): void {
  cached = null;
  warned = false;
}
