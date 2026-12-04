import type { Metadata } from "next";
import { Suspense } from "react";
import { GuestLink } from "@/components/auth-block/guest-link";
import { AuthPage } from "@/components/auth-block/auth-page";
import { AuthMethodsClient, AuthMethodsLoading } from "@/components/auth-block/auth-methods-client";
import { AuthUnavailable } from "@/components/auth-block/auth-unavailable";
import { getSupabaseConfig } from "@/lib/auth/config";
import { isLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/auth/login">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getT(locale)("auth.login.title"), robots: { index: false, follow: false } } : {};
}

export default async function Page({ params }: PageProps<"/[locale]/auth/login">) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  return (
    <>
      <AuthPage locale={locale}>
        <Suspense fallback={<AuthMethodsLoading />}>
          <AuthMethodsClient mode="login" unavailable={<AuthUnavailable locale={locale} />} />
        </Suspense>
      </AuthPage>
      {getSupabaseConfig() && <GuestLink locale={locale} />}
    </>
  );
}
