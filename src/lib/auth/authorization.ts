import type { Me } from "./me";

/** What a team member may do (D14). The names are the backend's own (`/me.permissions`); the backend decides, this only decides what to RENDER. */
export type Permission =
  | "RESERVATIONS" | "PAYMENTS_RECORD" | "PAYMENTS_CORRECT" | "PAYMENTS_VERIFY" | "INVENTORY_VIEW" | "INVENTORY_ADJUST" | "CATALOG_MANAGE" | "CUSTOMERS_VIEW" | "CUSTOMERS_EDIT"
  | "REPORTS_VIEW" | "NOTIFICATIONS_VIEW" | "NOTIFICATIONS_RESEND" | "SETTINGS_MANAGE" | "TEAM_MANAGE" | "SECURITY_MANAGE";

/** Power order matches the server: OWNER, then a delegated ADMIN, then MANAGER, then counter STAFF. */
export const staffRoles = ["OWNER", "ADMIN", "MANAGER", "STAFF"] as const;
export type StaffRole = (typeof staffRoles)[number];

/** Roles this person may assign. The server refuses anything else. A manager never reaches the team page. */
export function assignableRoles(actor: string | null | undefined): readonly StaffRole[] {
  if (actor === "OWNER") return staffRoles;
  if (actor === "ADMIN") return staffRoles.filter((role) => role !== "OWNER");
  return [];
}

/**
 * The ONE place that decides what a signed-in user may do in the UI. `canAccessAdmin`: is this person an active team member. `hasPermission`: did the BACKEND
 * grant this permission (deny by default: unknown names and missing lists grant nothing). This only decides what to RENDER — the backend authorizes every
 * `/api/v1/admin/**` request itself, so a hidden button is a convenience, never the protection.
 */
export function canAccessAdmin(me: Me | null | undefined): boolean {
  return me?.staff === true;
}

/**
 * Whether to OFFER a link to the administration (account menu, mobile menu): active team members, and members who only still owe the second factor
 * (the administration shows them the verification step). It decides what to render and nothing else: `/admin` runs the server gate for everyone who follows the link.
 */
export function canSeeAdminEntry<T extends { staff: boolean; mfaRequired?: boolean }>(me: T | null | undefined): boolean {
  return me?.staff === true || me?.mfaRequired === true;
}

export function hasPermission(me: Me | null | undefined, permission: Permission | string): boolean {
  return me?.staff === true && me.permissions.includes(permission);
}
