"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import type { Locale } from "@/i18n/config";
import { useT } from "@/i18n/provider";
import { ServerCrash, Settings2, ShieldAlert } from "lucide-react";
import { AdminSignOutButton } from "./admin-actions";
import { AdminIdentityProvider } from "./admin-identity";
import { AdminLoading, AdminShell } from "./admin-shell";
import { StaffMfa } from "./staff-mfa";
import { Link } from "@/i18n/link";
import { authStore } from "@/lib/auth/auth-store";
import { appContext, useAppContext } from "@/lib/auth/use-app-context";
import { adminGateState } from "@/lib/auth/admin-gate-state";
import { getSupabaseConfig } from "@/lib/auth/config";

const displayName = (email: string) => {
  const local = email.split("@")[0] ?? "";
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : "Staff";
};

/**
 * Client-side display gate. Spring Boot remains the authorization boundary and checks every admin API request.
 * The server renders only the loading state; staff data is fetched after Supabase confirms the browser session.
 */
export function AdminGate({ locale, children }: { locale: Locale; children: ReactNode }) {
  const context = useAppContext();
  const state = adminGateState(context);
  const router = useRouter();
  const t = useT();

  const configured = getSupabaseConfig() !== null;

  useEffect(() => authStore.settleSignOut(), []);

  useEffect(() => {
    if (!configured || authStore.isSigningOut()) return;
    const expired = state === "expired" || (state === "login" && authStore.hadStaleSession());
    if (expired) router.replace(`/${locale}/auth/login?status=expired&next=%2Fadmin`);
    else if (state === "login") router.replace(`/${locale}/auth/login?next=%2Fadmin`);
  }, [configured, locale, router, state]);

  // nothing to sign in to: authentication is not configured on this deployment
  if (!configured) {
    return <GateMessage icon={<Settings2 aria-hidden />} title={t("admin.guard.notConfiguredTitle")} text={t("admin.guard.notConfiguredText")} />;
  }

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

  return (
    <GateMessage
      icon={unavailable ? <ServerCrash aria-hidden /> : <ShieldAlert aria-hidden />}
      title={unavailable ? t("admin.guard.unreachableTitle") : t("admin.guard.forbiddenTitle")}
      text={unavailable ? t("admin.guard.unreachableText") : t("admin.guard.forbiddenText", { email })}
      action={unavailable
        ? <Button variant="primary" onClick={() => void appContext.refresh()}>{t("admin.guard.retry")}</Button>
        : <AdminSignOutButton label={t("admin.guard.forbiddenAction")} />}
    >
      {!unavailable && (
        // Only a link to redeem an invitation: no administrative data. Administrators are granted at the sign-in provider (app_metadata.roles) and synchronized by the API on sign-in; nothing is provisioned from here.
        <p className="mt-4 border-t border-line pt-4 text-label font-normal text-ink-soft">{t("admin.guard.joinText")} <Link href="/account/join-team" className="font-semibold text-brand-700 underline underline-offset-2">{t("admin.guard.joinLink")}</Link></p>
      )}
    </GateMessage>
  );
}

/** Why the administration is not shown. It holds no administrative data. */
function GateMessage({ icon, title, text, action, children }: { icon: ReactNode; title: string; text: string; action?: ReactNode; children?: ReactNode }) {
  const t = useT();
  return (
    <div className="grid min-h-dvh place-items-center bg-sand-50 p-4">
      <main id="main" className="w-full max-w-lg rounded-card border border-line bg-surface p-4">
        <EmptyState icon={icon} title={title} description={text}>
          {action}
          <ButtonLink href="/" variant="outline">{t("admin.guard.backToStore")}</ButtonLink>
        </EmptyState>
        {children}
      </main>
    </div>
  );
}
