"use client";

import { useState } from "react";
import { useLocale, useT } from "@/i18n/provider";
import { mapAuthError } from "@/lib/auth/errors";
import { type OAuthProviderId, oauthRequest, providerLabel } from "@/lib/auth/oauth-providers";
import { getBrowserClient } from "@/lib/auth/supabase-browser";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { ProviderIcon } from "./provider-icon";

/**
 * The OAuth part of the sign-in and sign-up cards. Based on the official Supabase UI block `social-auth-nextjs` (https://supabase.com/ui/r/social-auth-nextjs.json), components/login-form.tsx:
 * the same `supabase.auth.signInWithOAuth({ provider, options: { redirectTo } })` call (PKCE), the same loading/error state, the same shadcn Button. Deviations, all required by this app:
 *  - it is NOT a card of its own: it renders inside the sign-in / sign-up card, below the e-mail form, after a divider ("Or continue with"), so the page is one cohesive card;
 *  - the provider is not hard-coded: it iterates the list it is given and passes each id, unchanged, to Supabase (one component for every provider; labels and marks come from the single
 *    provider table in lib/auth/oauth-providers.ts and `ProviderIcon`);
 *  - nothing renders for an empty list (no empty divider, no empty section);
 *  - i18n strings, the shared browser client, and `redirectTo` goes through the locale callback route with the official `safeNextPath`.
 * Sign-in and sign-up are the same call: Supabase creates the account for a new person and signs an existing one in.
 */
export function OAuthProviderButtons({ providers, showDivider = true, className }: { providers: readonly OAuthProviderId[]; showDivider?: boolean; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState<OAuthProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (providers.length === 0) return null;

  const handleSocialLogin = async (provider: OAuthProviderId) => {
    const supabase = getBrowserClient();
    setBusy(provider);
    setError(null);
    try {
      if (!supabase) throw Object.assign(new Error("not_configured"), { code: "not_configured" });
      const { error } = await supabase.auth.signInWithOAuth(oauthRequest(provider, { origin: window.location.origin, locale, search: window.location.search }));
      if (error) throw error;
    } catch (error: unknown) {
      setError(t(`auth.errors.${(error as { code?: unknown })?.code === "not_configured" ? "not_configured" : mapAuthError(error)}`));
      setBusy(null);
    }
  };

  return (
    <div className={cn("flex flex-col gap-4", className)} data-slot="oauth-providers">
      {showDivider && (
        <div role="separator" className="flex items-center gap-4 text-sm font-medium text-muted-foreground">
          <span aria-hidden className="h-px flex-1 bg-border" />
          <span>{t("auth.oauth.divider")}</span>
          <span aria-hidden className="h-px flex-1 bg-border" />
        </div>
      )}
      <ul className="flex flex-col gap-2.5">
        {providers.map((provider) => (
          <li key={provider}>
            <Button type="button" variant="outline" className="w-full justify-center gap-3" data-provider={provider} disabled={busy !== null} onClick={() => void handleSocialLogin(provider)}>
              <ProviderIcon provider={provider} />
              {busy === provider ? t("auth.oauth.redirecting") : t("auth.oauth.continueWith", { provider: providerLabel(provider) })}
            </Button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="rounded-control border border-destructive/20 bg-danger-bg px-3.5 py-2.5 text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}
