"use client";

import { canSeeAdminEntry } from "./authorization";
import { useAppContext } from "./use-app-context";

/**
 * Should the storefront OFFER the link to the administration to this visitor? True only when the backend's application context (one `GET /api/v1/me` per signed-in user, shared with
 * the rest of the interface) says team member (or "second factor pending"). Guests cause no request at all. This decides what to show and nothing else: `/admin` is gated on the
 * server for everybody, and the backend authorizes every admin call; hiding the link from customers is a courtesy, never the protection.
 */
export function useAdminEntry(): boolean {
  const state = useAppContext();
  return state.status === "ready" && canSeeAdminEntry(state.me);
}
