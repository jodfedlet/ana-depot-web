import { AuthPage } from "@/components/auth-block/auth-page";
import { SignUpClosed } from "@/components/auth-block/sign-up-closed";
import { SignUpForm } from "@/components/auth-block/sign-up-form";
import { Seo } from "@/components/seo/seo";
import { Skeleton } from "@/components/ui/states";
import { useT } from "@/i18n/provider";
import { useAuthMethods } from "@/lib/auth/use-auth-methods";

/** The methods offered come from the Supabase project's real settings and the owner's provider list: every OAuth provider enabled there, a clear notice when account creation is closed. */
export function Component() {
  const t = useT();
  const methods = useAuthMethods();
  return (
    <>
      <Seo title={t("auth.signUp.title")} noindex nofollow />
      <AuthPage>
        {/* Same providers as the sign-in card; OAuth creates the account of a new person, so it follows "Allow new users to sign up" and not the e-mail provider. */}
        {!methods
          ? <Skeleton className="h-96 w-full" />
          : methods.signUp
            ? <SignUpForm providers={methods.providers} />
            : methods.signUpOpen && methods.providers.length > 0
              ? <SignUpForm providers={methods.providers} showEmail={false} />
              : <SignUpClosed />}
      </AuthPage>
    </>
  );
}
