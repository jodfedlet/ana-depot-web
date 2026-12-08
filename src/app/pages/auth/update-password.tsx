import { AuthPage } from "@/components/auth-block/auth-page";
import { UpdatePasswordForm } from "@/components/auth-block/update-password-form";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo title={t("auth.update.title")} noindex nofollow />
      <AuthPage><UpdatePasswordForm /></AuthPage>
    </>
  );
}
