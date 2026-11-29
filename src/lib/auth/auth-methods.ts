import { type SupabaseConfig, getSupabaseConfig } from "./config";
import { type OAuthProviderId, configuredOAuthProviders, discoverEnabledProviders, resolveProviders } from "./oauth-providers";

/**
 * Which sign-in methods the Supabase project REALLY offers, read at run time from GoTrue's public settings endpoint
 * (`GET <project url>/auth/v1/settings`, the document the Supabase dashboard's Sign In / Providers page edits). It carries `external`, a map of every provider (and of the
 * e-mail / phone switches) to a boolean, and `disable_signup`. Nothing secret is in it and the publishable key is enough.
 *
 * It tells the screens: which OAuth providers are enabled (any of them: nothing here is provider-specific), whether the e-mail provider is enabled, whether account creation is open.
 * How the OAuth list is combined with the owner's list (`NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS`): lib/auth/oauth-providers.ts, `resolveProviders`. docs/authentication.md, "Which methods are offered".
 */
export interface AuthSettings {
  /** OAuth providers enabled in the project (valid provider ids only, default order). */
  enabledProviders: OAuthProviderId[];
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
  if (typeof external.email !== "boolean") return null;
  const flags: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(external)) if (typeof value === "boolean") flags[key] = value;
  return { enabledProviders: discoverEnabledProviders(flags), emailEnabled: external.email, signUpOpen: !b.disable_signup };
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
  /** OAuth providers to offer, in display order (possibly none). The same list serves sign-in and sign-up. */
  providers: OAuthProviderId[];
  /** Show the e-mail + password forms (sign-in, sign-up, recovery). */
  emailPassword: boolean;
  /** Account creation is open (the project does not have "Allow new users to sign up" off). Applies to OAuth sign-up too. */
  signUpOpen: boolean;
  /** Account creation by e-mail + password is available (e-mail provider on AND sign-up open). */
  signUp: boolean;
  /** `supabase` = read from the project just now; `fallback` = the settings could not be read, so the owner's build-time list applies. */
  source: "supabase" | "fallback";
}

/**
 * Decision rule (pure, tested). With the project's settings known they are the truth about what can work: only enabled providers are offered (never a button that would end on a
 * Supabase error), and a closed project (`disable_signup`) shows a clear notice instead of a form that Supabase would refuse. With the settings unknown (Supabase unreachable) the
 * e-mail forms are offered (their errors are mapped and translated) and OAuth follows the owner's list alone.
 */
export function resolveAuthMethods(settings: AuthSettings | null, configured: readonly OAuthProviderId[] = configuredOAuthProviders().ids): AuthMethods {
  if (!settings) return { providers: resolveProviders(configured, null), emailPassword: true, signUpOpen: true, signUp: true, source: "fallback" };
  return {
    providers: resolveProviders(configured, settings.enabledProviders),
    emailPassword: settings.emailEnabled,
    signUpOpen: settings.signUpOpen,
    signUp: settings.emailEnabled && settings.signUpOpen,
    source: "supabase",
  };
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
let warnedProviders = false;

/** Server-side: the methods offered on this deployment right now. `null` configuration (auth unavailable) is handled by the caller before this is used. */
export async function getAuthMethods(now: () => number = Date.now): Promise<AuthMethods> {
  const config = getSupabaseConfig();
  const configured = configuredOAuthProviders();
  if (configured.rejected.length > 0 && !warnedProviders) {
    warnedProviders = true;
    console.error(`[auth] NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS contains identifiers this application cannot start and will ignore: ${configured.rejected.join(", ")}.`);
  }
  if (!config) return resolveAuthMethods(null, configured.ids);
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
  return resolveAuthMethods(cached.settings, configured.ids);
}

/** Test hook: forget the remembered answer. */
export function resetAuthMethodsCache(): void {
  cached = null;
  warned = false;
  warnedProviders = false;
}
