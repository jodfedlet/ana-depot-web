import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthErrorContent } from "@/components/auth-block/auth-error-content";
import { isLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/auth/error">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getT(locale)("auth.error.title"), robots: { index: false, follow: false } } : {};
}

export default async function Page({ params }: PageProps<"/[locale]/auth/error">) {
  const { locale } = await params;
  return isLocale(locale) ? <Suspense><AuthErrorContent /></Suspense> : null;
}
