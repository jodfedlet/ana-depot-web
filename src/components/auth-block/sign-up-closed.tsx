import { Link } from "@/i18n/link";
import type { Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

/**
 * Rendered instead of the sign-up form when the Supabase project has account creation switched off (`disable_signup`, read at run time in lib/auth/auth-methods.ts).
 * It says so plainly instead of showing a form Supabase would refuse; it has no inputs. Existing customers sign in as usual.
 */
export function SignUpClosed({ locale }: { locale: Locale }) {
  const t = getT(locale);
  return (
    <Card role="status">
      <CardHeader>
        <CardTitle>{t("auth.signUpClosed.title")}</CardTitle>
        <CardDescription>{t("auth.signUpClosed.text")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Button asChild className="h-auto min-h-12 w-full py-2.5 text-center whitespace-normal"><Link href="/auth/login">{t("auth.signUpClosed.signIn")}</Link></Button>
        <Button asChild variant="outline" className="h-auto min-h-12 w-full py-2.5 text-center whitespace-normal"><Link href="/products">{t("auth.unavailable.shop")}</Link></Button>
      </CardContent>
    </Card>
  );
}
