import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { AuthShell } from "@/components/auth-block/shell";
import { Seo } from "@/components/seo/seo";
import { Skeleton } from "@/components/ui/states";
import { useLocale, useT } from "@/i18n/provider";
import { completeAuthCallback } from "@/lib/auth/callback";
import { getBrowserClient } from "@/lib/auth/supabase-browser";

/** /auth/callback: completes the e-mailed link or the OAuth round trip in the browser (lib/auth/callback.ts), then REPLACES this URL so the one-time code leaves the history. */
export function Component() {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  useEffect(() => {
    let active = true;
    void completeAuthCallback(new URLSearchParams(search), window.location.origin, getBrowserClient()).then((path) => {
      if (active) void navigate(`/${locale}${path}`, { replace: true });
    });
    return () => { active = false; };
  }, [search, locale, navigate]);
  return (
    <AuthShell>
      <Seo title={t("common.loading")} noindex nofollow />
      <div role="status" aria-label={t("common.loading")}><Skeleton className="h-48 w-full" /></div>
    </AuthShell>
  );
}
