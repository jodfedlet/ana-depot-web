"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useLocale } from "@/i18n/provider";
import { authStore } from "@/lib/auth/auth-store";
import type { Permission } from "@/lib/auth/authorization";
import { rememberAccess } from "@/lib/api/admin/access-recheck";

/** Who is using the administration. Display only: it comes from the authenticated browser's backend application context. */
export interface AdminIdentity {
  email: string;
  name: string;
  /** OWNER | ADMIN | MANAGER | STAFF, from the backend's staff table. */
  role: string | null;
  permissions: string[];
  /** This session is in through a recovery code (time-limited), not an authenticator. */
  mfaRecovered: boolean;
}
const Ctx = createContext<AdminIdentity | null>(null);

export function AdminIdentityProvider({ identity, children }: { identity: AdminIdentity; children: ReactNode }) {
  // what the page was rendered with: when the API later refuses a call, the page compares it with what the API says now (lib/api/admin/access-recheck.ts)
  useEffect(() => rememberAccess({ role: identity.role, permissions: identity.permissions }), [identity.role, identity.permissions]);
  return <Ctx value={identity}>{children}</Ctx>;
}

export function useAdminSession() {
  const identity = useContext(Ctx);
  const locale = useLocale();
  const permissions = identity?.permissions ?? [];
  return {
    session: identity,
    role: identity?.role ?? null,
    mfaRecovered: identity?.mfaRecovered ?? false,
    permissions,
    /** What to SHOW. The backend refuses what a role may not do, whatever the screen offers. */
    can: (permission: Permission) => permissions.includes(permission),
    /** Ends the Supabase session, then returns to the sign-in page. */
    signOut: async () => {
      await authStore.signOut();
      // Unmount the client gate before its signed-out redirect can race this explicit destination.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/${locale}/auth/login?status=signed_out`);
    },
  };
}
