"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/states";
import type { Locale } from "@/i18n/config";
import { useT } from "@/i18n/provider";
import { authStore } from "@/lib/auth/auth-store";
import { useSession } from "@/lib/auth/use-session";

/**
 * Client-side identity gate for the customer account area. Browsing, the cart, guest reservations and tracking remain
 * available without an account. Individual account views also wait for the backend application context.
 */
export function AccountGate({ locale, children }: { locale: Locale; children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const t = useT();

  useEffect(() => authStore.settleSignOut(), []);

  useEffect(() => {
    // while a sign-out is in progress its own destination wins ("you are signed out"), not this redirect
    if (status === "signed_out" && !authStore.isSigningOut()) router.replace(`/${locale}/auth/login?next=%2Faccount`);
  }, [locale, router, status]);

  if (status !== "signed_in") {
    return <div role="status" aria-label={t("common.loading")}><Skeleton className="h-8 w-56" /><Skeleton className="mt-4 h-40 w-full" /></div>;
  }
  return <>{children}</>;
}
