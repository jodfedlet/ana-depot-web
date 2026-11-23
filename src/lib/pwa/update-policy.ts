/**
 * Pure rules for applying a new deployment (tested in update-policy.test.ts). The browser parts live in the update coordinator and the worker registration modules.
 *
 * A new version is NEVER announced to the person. It is applied silently, and only at a moment that cannot cost them work:
 *  - `route-change`: they just moved to another page (whatever was on the previous page is already gone),
 *  - `hidden`: the tab is in the background,
 *  - `idle`: nobody has touched the page for a while.
 * It is never applied while something is being written, typed or paid (`busy`), on the pages where a reload would interrupt a reservation, a payment or a sign-in,
 * or twice within a minute (no reload loop, even if a deployment keeps changing).
 */
export type UpdateTrigger = "route-change" | "hidden" | "idle" | "continue";

/** Never reload more than once in this window. */
export const UPDATE_RELOAD_COOLDOWN_MS = 60_000;
/** A visible tab nobody has touched for this long may be updated. */
export const UPDATE_IDLE_MS = 5 * 60_000;

/** Reserving, tracking/paying a reservation and signing in (including the second factor) are multi-step: a reload there is never "free". */
const BLOCKED = /^\/(fr|ht)\/(reserve|reservations|auth|payment)(\/|$)/;
export const isUpdateBlockedPath = (pathname: string): boolean => BLOCKED.test(pathname);

export interface UpdateContext {
  trigger: UpdateTrigger;
  pathname: string;
  /** A write is in flight, an upload is running, a form holds typed text, or a page declared unsaved changes. */
  busy: boolean;
  /** Milliseconds since the last automatic reload of this browser tab session, or null if there was none. */
  sinceLastReloadMs: number | null;
  /** Milliseconds since the last click/key press on the page. */
  idleMs: number;
}

export function canApplyUpdate({ trigger, pathname, busy, sinceLastReloadMs, idleMs }: UpdateContext): boolean {
  if (busy) return false;
  if (isUpdateBlockedPath(pathname)) return false;
  if (sinceLastReloadMs !== null && sinceLastReloadMs >= 0 && sinceLastReloadMs < UPDATE_RELOAD_COOLDOWN_MS) return false;
  if (trigger === "idle") return idleMs >= UPDATE_IDLE_MS;
  return true;
}
