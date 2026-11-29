import type { Provider } from "@supabase/supabase-js";
import { safeNextPath } from "@/lib/safe-next-path";

/**
 * OAuth providers: ONE metadata table and a few pure functions. Nothing in the UI is provider-specific: the sign-in and sign-up cards iterate the list this module
 * produces and pass each id, unchanged, to `supabase.auth.signInWithOAuth({ provider })`.
 *
 * What a "valid" id is: the installed Supabase SDK's own `Provider` type (compile-time: `PROVIDERS` is a `Record` over every provider the SDK knows, so upgrading the SDK to a
 * version with a new provider fails `tsc` until a label is added here) plus Supabase's `custom:<name>` identifiers for custom OIDC/OAuth providers. The SDK exports no runtime
 * list, hence this single table. Anything else is "unsupported": it is skipped, never rendered and never sent to Supabase.
 *
 * Which providers are shown (`resolveProviders`, lib/auth/auth-methods.ts): the owner's list `NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS` (build time; allow-list AND display order) combined with
 * what the Supabase project itself reports as enabled (run time, `GET /auth/v1/settings`). Secrets (client id/secret) live only in the Supabase dashboard.
 */
export type OAuthProviderId = Provider;
type KnownProvider = Exclude<Provider, `custom:${string}`>;

interface ProviderMeta {
  /** Brand name: a proper noun, the same in every language. */
  label: string;
}

/** Display order when the owner gives no list (insertion order of this object). */
const PROVIDERS: Record<KnownProvider, ProviderMeta> = {
  google: { label: "Google" },
  apple: { label: "Apple" },
  facebook: { label: "Facebook" },
  azure: { label: "Microsoft" },
  github: { label: "GitHub" },
  gitlab: { label: "GitLab" },
  linkedin_oidc: { label: "LinkedIn" },
  twitter: { label: "Twitter" },
  x: { label: "X" },
  discord: { label: "Discord" },
  slack_oidc: { label: "Slack" },
  spotify: { label: "Spotify" },
  twitch: { label: "Twitch" },
  notion: { label: "Notion" },
  figma: { label: "Figma" },
  bitbucket: { label: "Bitbucket" },
  kakao: { label: "Kakao" },
  keycloak: { label: "Keycloak" },
  workos: { label: "WorkOS" },
  zoom: { label: "Zoom" },
  fly: { label: "Fly.io" },
  linkedin: { label: "LinkedIn" },
  slack: { label: "Slack" },
};

/** Names people write that are not Supabase's identifier. Anything not listed here must already be a Supabase identifier (after the normalisation below). */
const ALIASES: Record<string, KnownProvider> = {
  microsoft: "azure",
  azure_ad: "azure",
};

const CUSTOM = /^custom:[a-z0-9][a-z0-9._-]{0,59}$/;

/** One configured identifier -> a valid provider id, or null (empty, unsupported, malformed). Trims, lowercases, drops stray characters, maps `-` to `_`, applies aliases. */
export function normalizeProviderId(raw: string): OAuthProviderId | null {
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_:.-]/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("custom:")) return CUSTOM.test(cleaned) ? (cleaned as OAuthProviderId) : null;
  const underscored = cleaned.replace(/-/g, "_");
  const id = ALIASES[underscored] ?? underscored;
  return Object.prototype.hasOwnProperty.call(PROVIDERS, id) ? (id as OAuthProviderId) : null;
}

export interface ParsedProviderList {
  /** Valid ids in the order written, without duplicates. */
  ids: OAuthProviderId[];
  /** Entries that were ignored (unsupported or malformed), as written (trimmed). */
  rejected: string[];
}

/** Parses a comma-separated list such as `google, Apple ,facebook,microsoft,nope`. */
export function parseProviderList(raw: string | undefined | null): ParsedProviderList {
  const ids: OAuthProviderId[] = [];
  const rejected: string[] = [];
  for (const part of (raw ?? "").split(",")) {
    if (!part.trim()) continue;
    const id = normalizeProviderId(part);
    if (!id) rejected.push(part.trim().slice(0, 40));
    else if (!ids.includes(id)) ids.push(id);
  }
  return { ids, rejected };
}

/** The owner's list for THIS build (`NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS`, inlined at build time; the reference must stay literal for Next to inline it). */
export function configuredOAuthProviders(): ParsedProviderList {
  return parseProviderList(process.env.NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS);
}

/**
 * The providers a Supabase project reports as enabled: `external` of GoTrue's settings maps each provider to a boolean (and also carries non-provider switches such as
 * `email`, `phone`, `anonymous_users`). Only keys that are valid provider ids count, so those switches, and providers this SDK cannot start, are ignored. Default order.
 */
export function discoverEnabledProviders(external: Record<string, boolean>): OAuthProviderId[] {
  const enabled = new Set<string>();
  for (const [key, on] of Object.entries(external)) {
    if (on !== true) continue;
    const id = normalizeProviderId(key);
    if (id && id === key) enabled.add(id);
  }
  return (Object.keys(PROVIDERS) as KnownProvider[]).filter((id) => enabled.has(id));
}

/**
 * The decision rule (pure, tested):
 *  - the owner's list is set, Supabase readable -> the owner's list, in the owner's order, minus providers Supabase does not report as enabled (no button that leads to an error);
 *    `custom:` ids are kept as written (GoTrue does not report them, so the owner's word is all there is);
 *  - the owner's list is set, Supabase unreadable -> the owner's list as written;
 *  - no list, Supabase readable -> every enabled provider, in the default order (adding a provider in the dashboard is enough);
 *  - no list, Supabase unreadable -> nothing.
 */
export function resolveProviders(configured: readonly OAuthProviderId[], enabledInSupabase: readonly OAuthProviderId[] | null): OAuthProviderId[] {
  if (enabledInSupabase === null) return [...configured];
  if (configured.length === 0) return [...enabledInSupabase];
  return configured.filter((id) => id.startsWith("custom:") || enabledInSupabase.includes(id));
}

/** The name shown on the button. Known providers have a brand label; a custom one shows its identifier in Title Case. */
export function providerLabel(id: OAuthProviderId): string {
  if (Object.prototype.hasOwnProperty.call(PROVIDERS, id)) return PROVIDERS[id as KnownProvider].label;
  return id.replace(/^custom:/, "").split(/[-_.]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") || id;
}

/** Where Supabase must send the browser back to: this site's callback for the current language, with a checked `next`. Pure so it can be tested without a browser. */
export function oauthRedirectTo(origin: string, locale: string, next: string): string {
  return `${origin}/${locale}/auth/callback?next=${encodeURIComponent(next)}`;
}

/**
 * The exact argument of `supabase.auth.signInWithOAuth` for a provider: the id is passed through unchanged, `redirectTo` is this site's callback for the current language and
 * `next` (from the page's `?next=`) goes through the official `safeNextPath` (an open redirect is replaced by `/account`). Pure, so every provider's initiation is testable.
 */
export function oauthRequest(provider: OAuthProviderId, page: { origin: string; locale: string; search: string }): { provider: OAuthProviderId; options: { redirectTo: string } } {
  const next = new URLSearchParams(page.search).get("next");
  return { provider, options: { redirectTo: oauthRedirectTo(page.origin, page.locale, safeNextPath(next, "/account", page.origin)) } };
}
