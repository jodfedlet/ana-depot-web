
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import type { ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { useT } from "@/i18n/provider";
import { ShieldAlert, ServerCrash } from "lucide-react";
import { AdminSignOutButton } from "./admin-actions";
import { AdminIdentityProvider } from "./admin-identity";
import { AdminLoading, AdminShell } from "./admin-shell";
import { StaffMfa } from "./staff-mfa";
import { Link } from "@/components/navigation/link";
import { authStore } from "@/lib/auth/auth-store";
import { appContext, useAppContext } from "@/lib/auth/use-app-context";
import { adminGateState } from "@/lib/auth/admin-gate-state";
import { loginPath } from "@/lib/auth/paths";

const displayName = (email: string) => {
  const local = email.split("@")[0] ?? "";
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : "Staff";
};

/**
 * Client-side display gate. Spring Boot remains the authorization boundary and checks every admin API request.
 * The server renders only the loading state; staff data is fetched after Supabase confirms the browser session.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const context = useAppContext();
  const state = adminGateState(context);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const t = useT();
  const requested = `${pathname}${search}`; // sign-in returns to the page that was asked for

  useEffect(() => {
    if (authStore.isSigningOut()) return;
    if (state === "login") void navigate(loginPath(requested), { replace: true });
    if (state === "expired") void navigate(loginPath(requested, "expired"), { replace: true });
  }, [navigate, requested, state]);

  if (state === "loading" || state === "login" || state === "expired") {
    return <AdminLoading />;
  }

  if (state === "allowed" && context.status === "ready") {
    return (
      <AdminIdentityProvider identity={{ email: context.me.email, name: displayName(context.me.email), role: context.me.role, permissions: context.me.permissions, mfaRecovered: context.me.mfaRecovered }}>
        <AdminShell>{children}</AdminShell>
      </AdminIdentityProvider>
    );
  }

  if (state === "mfa") {
    // an active team member whose session has not passed the second factor yet: nothing of the administration is rendered, only the verification step
    return (
      <div className="grid min-h-dvh place-items-center bg-sand-50 p-4">
        <main id="main" className="w-full max-w-lg space-y-4 rounded-card border border-line bg-surface p-6">
          <StaffMfa />
          <AdminSignOutButton label={t("admin.guard.forbiddenAction")} variant="outline" />
        </main>
      </div>
    );
  }
  const unavailable = state === "unavailable";
  const email = context.status === "ready" || context.status === "suspended" ? context.me.email : "";
  const view = unavailable
    ? { icon: <ServerCrash aria-hidden />, title: t("admin.guard.unreachableTitle"), text: t("admin.guard.unreachableText") }
    : { icon: <ShieldAlert aria-hidden />, title: t("admin.guard.forbiddenTitle"), text: t("admin.guard.forbiddenText", { email }) };

  return (
    <div className="grid min-h-dvh place-items-center bg-sand-50 p-4">
      <main id="main" className="w-full max-w-lg rounded-card border border-line bg-surface p-4">
        <EmptyState icon={view.icon} title={view.title} description={view.text}>
          {unavailable
            ? <Button variant="primary" onClick={() => void appContext.refresh()}>{t("admin.guard.retry")}</Button>
            : <AdminSignOutButton label={t("admin.guard.forbiddenAction")} />}
          <ButtonLink href="/" variant="outline">{t("admin.guard.backToStore")}</ButtonLink>
        </EmptyState>
        {!unavailable && (
          // Only a link to redeem an invitation: no administrative data. Administrators are granted at the sign-in provider (app_metadata.roles) and synchronized by the API on sign-in; nothing is provisioned from here.
          <p className="mt-4 border-t border-line pt-4 text-label font-normal text-ink-soft">{t("admin.guard.joinText")} <Link href="/account/join-team" className="font-semibold text-brand-700 underline underline-offset-2">{t("admin.guard.joinLink")}</Link></p>
        )}
      </main>
    </div>
  );
}
