import { AuthPage } from "@/components/auth-block/auth-page";
import { SignUpSuccess } from "@/components/auth-block/sign-up-success";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo title={t("auth.signUpSuccess.title")} noindex nofollow />
      <AuthPage><SignUpSuccess /></AuthPage>
    </>
  );
}
