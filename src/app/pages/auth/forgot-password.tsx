import { AuthPage } from "@/components/auth-block/auth-page";
import { ForgotPasswordForm } from "@/components/auth-block/forgot-password-form";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo title={t("auth.forgot.title")} noindex nofollow />
      <AuthPage><ForgotPasswordForm /></AuthPage>
    </>
  );
}
