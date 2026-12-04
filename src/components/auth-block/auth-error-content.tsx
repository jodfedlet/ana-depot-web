"use client";

import { useSearchParams } from "next/navigation";
import { AuthShell } from "./shell";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Link } from "@/i18n/link";
import { useT } from "@/i18n/provider";

export function AuthErrorContent() {
  const reason = useSearchParams().get("reason");
  const t = useT();
  const oauth = reason === "oauth";
  return (
    <AuthShell>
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
