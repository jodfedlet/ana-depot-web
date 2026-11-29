import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { GuestLink } from "@/components/auth-block/guest-link";
import { AuthPage } from "@/components/auth-block/auth-page";
import { LoginForm } from "@/components/auth-block/login-form";
import { getAuthMethods } from "@/lib/auth/auth-methods";
import { AuthUnavailable } from "@/components/auth-block/auth-unavailable";
import { getSupabaseConfig } from "@/lib/auth/config";
import { isLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/auth/login">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getT(locale)("auth.login.title"), robots: { index: false, follow: false } } : {};
}

async function Content({ locale, searchParams }: { locale: "fr" | "ht"; searchParams: PageProps<"/[locale]/auth/login">["searchParams"] }) {
  const { status } = await searchParams;
  await connection();   // per-request: a provider appears as soon as it is enabled in the Supabase dashboard (lib/auth/auth-methods.ts), with no rebuild
  const methods = await getAuthMethods();
  return (
    <>
      <AuthPage locale={locale}>
        {/* ONE card: e-mail form, divider, one button per OAuth provider (none when there are none). Nothing to offer at all = the localized "unavailable" state. */}
        {methods.emailPassword || methods.providers.length > 0
          ? <LoginForm status={status === "expired" || status === "signed_out" ? status : undefined} providers={methods.providers} showEmail={methods.emailPassword} />
          : <AuthUnavailable locale={locale} />}
      </AuthPage>
      {getSupabaseConfig() && <GuestLink locale={locale} />}
    </>
  );
}

export default async function Page({ params, searchParams }: PageProps<"/[locale]/auth/login">) {
  const { locale } = await params;
  return isLocale(locale) ? <Suspense><Content locale={locale} searchParams={searchParams} /></Suspense> : null;
}
