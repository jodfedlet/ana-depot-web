import { useSearchParams } from "react-router";
import { AuthShell } from "@/components/auth-block/shell";
import { Button } from "@/components/auth-block/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/auth-block/ui/card";
import { Seo } from "@/components/seo/seo";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";

/** Landing page for a failed e-mail link (expired, already used or invalid) or a cancelled/failed social sign-in (`?reason=oauth`). It never reveals why, nor whether an account exists. */
export function Component() {
  const t = useT();
  const reason = useSearchParams()[0].get("reason");
  const oauth = reason === "oauth"; // a cancelled or failed social sign-in: the link wording would be wrong
  return (
    <AuthShell>
      {/* The tab title is announced on navigation (route announcer): it must use the OAuth wording too, never the e-mail-link wording. */}
      <Seo title={t(oauth ? "auth.error.oauthTitle" : "auth.error.title")} noindex nofollow />
      <Card role="alert">
        <CardHeader>
          <CardTitle>{t(oauth ? "auth.error.oauthTitle" : "auth.error.title")}</CardTitle>
          <CardDescription>{t(oauth ? "auth.error.oauthDescription" : "auth.error.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {reason === "reset"
            ? <Button asChild className="h-auto min-h-12 w-full py-2.5 text-center whitespace-normal"><Link href="/auth/forgot-password">{t("auth.error.resetAgain")}</Link></Button>
            : <Button asChild className="h-auto min-h-12 w-full py-2.5 text-center whitespace-normal"><Link href="/auth/login">{t(oauth ? "auth.error.oauthAgain" : "auth.error.verifyAgain")}</Link></Button>}
          <Button asChild variant="outline" className="h-auto min-h-12 w-full py-2.5 text-center whitespace-normal"><Link href="/">{t("auth.error.backToStore")}</Link></Button>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
