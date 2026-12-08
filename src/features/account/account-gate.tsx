
import { useEffect } from "react";
import { useNavigate } from "react-router";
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
  const navigate = useNavigate();
  const t = useT();

  useEffect(() => {
    // The sign-out button navigates to the login page with its own confirmation: the gate only handles a session that ended by itself (expiry, other tab).
    if (status === "signed_out" && !authStore.isSigningOut()) void navigate(`/${locale}/auth/login?next=%2Faccount`, { replace: true });
  }, [locale, navigate, status]);

  if (status !== "signed_in") {
    return <div role="status" aria-label={t("common.loading")}><Skeleton className="h-8 w-56" /><Skeleton className="mt-4 h-40 w-full" /></div>;
  }
  return <>{children}</>;
}
