import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthPage } from "@/components/auth-block/auth-page";
import { AuthMethodsClient, AuthMethodsLoading } from "@/components/auth-block/auth-methods-client";
import { isLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/auth/sign-up">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getT(locale)("auth.signUp.title"), robots: { index: false, follow: false } } : {};
}

export default async function Page({ params }: PageProps<"/[locale]/auth/sign-up">) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  return <AuthPage locale={locale}><Suspense fallback={<AuthMethodsLoading />}><AuthMethodsClient mode="sign-up" /></Suspense></AuthPage>;
}
