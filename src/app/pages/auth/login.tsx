import { useSearchParams } from "react-router";
import { AuthPage } from "@/components/auth-block/auth-page";
import { AuthUnavailable } from "@/components/auth-block/auth-unavailable";
import { GuestLink } from "@/components/auth-block/guest-link";
import { LoginForm } from "@/components/auth-block/login-form";
import { Seo } from "@/components/seo/seo";
import { Skeleton } from "@/components/ui/states";
import { useT } from "@/i18n/provider";
import { getSupabaseConfig } from "@/lib/auth/config";
import { useAuthMethods } from "@/lib/auth/use-auth-methods";

/** The methods offered are read from the Supabase project at run time (lib/auth/auth-methods.ts): a provider appears as soon as it is enabled, without a rebuild. */
export function Component() {
  const t = useT();
  const status = useSearchParams()[0].get("status");
  const methods = useAuthMethods();
  return (
    <>
      <Seo title={t("auth.login.title")} noindex nofollow />
      <AuthPage footer={getSupabaseConfig() && <GuestLink />}>
        {/* ONE card: e-mail form, divider, one button per OAuth provider (none when there are none). Nothing to offer at all = the localized "unavailable" state. */}
        {!methods ? (
          <Skeleton className="h-96 w-full" />
        ) : methods.emailPassword || methods.providers.length > 0 ? (
          <LoginForm status={status === "expired" || status === "signed_out" ? status : undefined} providers={methods.providers} showEmail={methods.emailPassword} />
        ) : (
          <AuthUnavailable />
        )}
      </AuthPage>
    </>
  );
}
