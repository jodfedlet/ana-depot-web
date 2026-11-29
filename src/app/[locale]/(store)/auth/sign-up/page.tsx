import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { AuthPage } from "@/components/auth-block/auth-page";
import { SignUpClosed } from "@/components/auth-block/sign-up-closed";
import { SignUpForm } from "@/components/auth-block/sign-up-form";
import { getAuthMethods } from "@/lib/auth/auth-methods";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/auth/sign-up">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getT(locale)("auth.signUp.title"), robots: { index: false, follow: false } } : {};
}

/** The methods offered come from the Supabase project's real settings and the owner's provider list (lib/auth/auth-methods.ts): every OAuth provider enabled there, a clear notice when account creation is closed. */
async function Content({ locale }: { locale: Locale }) {
  await connection();   // per-request: the project's settings can change in the dashboard at any time
  const methods = await getAuthMethods();
  return (
    <AuthPage locale={locale}>
      {/* Same providers as the sign-in card; OAuth creates the account of a new person, so it follows "Allow new users to sign up" and not the e-mail provider. */}
      {methods.signUp
        ? <SignUpForm providers={methods.providers} />
        : methods.signUpOpen && methods.providers.length > 0
          ? <SignUpForm providers={methods.providers} showEmail={false} />
          : <SignUpClosed locale={locale} />}
    </AuthPage>
  );
}

export default async function Page({ params }: PageProps<"/[locale]/auth/sign-up">) {
  const { locale } = await params;
  return isLocale(locale) ? <Suspense><Content locale={locale} /></Suspense> : null;
}
