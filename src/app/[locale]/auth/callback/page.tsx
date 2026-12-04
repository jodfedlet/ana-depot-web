import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthCallbackContent } from "@/components/auth-block/auth-callback-content";
import { isLocale } from "@/i18n/config";

export default async function AuthCallbackPage({ params }: PageProps<"/[locale]/auth/callback">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <Suspense><AuthCallbackContent /></Suspense>;
}
