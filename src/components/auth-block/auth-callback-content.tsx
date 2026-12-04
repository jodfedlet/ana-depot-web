"use client";

import type { EmailOtpType } from "@supabase/supabase-js";
import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/states";
import { localizeHref } from "@/i18n/navigation";
import { useLocale, useT } from "@/i18n/provider";
import { getBrowserClient } from "@/lib/auth/supabase-browser";
import { safeNextPath } from "@/lib/safe-next-path";
import { AuthShell } from "./shell";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";

/**
 * Landing point of the links Supabase e-mails (sign-up verification, password recovery) and of the OAuth redirect. It exchanges the one-time `code` (PKCE) or
 * `token_hash` for a session stored in cookies, then sends the person to the intended screen: the work of the Supabase UI blocks' `app/auth/confirm` (`verifyOtp`)
 * and social `app/auth/oauth` (`exchangeCodeForSession`) routes, done in the browser. An OAuth failure or cancellation (`?error=…`, no `code`) or a rejected code
 * ends on /auth/error. Any failure is shown as an error page, never as a success. The final navigation REPLACES this page with a fresh load: the one-time code
 * leaves the history and every screen starts from the new session.
 */
export function AuthCallbackContent() {
  const search = useSearchParams().toString();
  const locale = useLocale();
  const t = useT();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // a one-time code is exchanged once
    started.current = true;
    const go = (path: string) => window.location.replace(localizeHref(path, locale));

    void (async () => {
      const params = new URLSearchParams(search);
      const next = safeNextPath(params.get("next"), "/account");
      const isOAuth = !params.has("token_hash") && (params.has("code") || params.has("error") || params.has("error_code"));
      const failure = `/auth/error?reason=${next.startsWith("/auth/update-password") ? "reset" : isOAuth ? "oauth" : "verify"}`;
      try {
        const supabase = getBrowserClient();
        if (!supabase) return go(failure);
        let error: unknown = new Error("missing_params");
        const code = params.get("code");
        const tokenHash = params.get("token_hash");
        const type = params.get("type") as EmailOtpType | null;
        if (code) ({ error } = await supabase.auth.exchangeCodeForSession(code));
        else if (tokenHash && type) ({ error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash }));
        go(error ? failure : next);
      } catch {
        go(failure);
      }
    })();
  }, [locale, search]);

  return (
    <AuthShell>
      <Card role="status">
        <CardHeader><CardTitle>{t("common.loading")}</CardTitle></CardHeader>
        <CardContent><Skeleton className="h-11 w-full" /></CardContent>
      </Card>
    </AuthShell>
  );
}
