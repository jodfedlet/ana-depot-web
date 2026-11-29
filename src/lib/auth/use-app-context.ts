"use client";

import { useSyncExternalStore } from "react";
import { getMe } from "@/lib/api/public";
import { type AppContextState, createAppContextStore } from "./app-context";
import { authStore } from "./auth-store";
import type { Me } from "./me";
import { type CurrencyCode } from "@/lib/money";

/** The one application-context store of the browser: the session (Supabase) says who, `GET /api/v1/me` says what Ana Dépôt knows and allows. */
export const appContext = createAppContextStore(authStore, () => getMe());

export function useAppContext(): AppContextState {
  return useSyncExternalStore(appContext.subscribe, appContext.getSnapshot, appContext.getServerSnapshot);
}

/** The context's `Me` once the API has answered for an ACTIVE account; null for guests, while loading, when suspended or when the API could not be asked. */
export function useMe(): Me | null {
  const s = useAppContext();
  return s.status === "ready" ? s.me : null;
}

/** Whether the backend OFFERS this capability to the signed-in person (display only: the endpoints decide). */
export function useCapability(name: string): boolean {
  return useMe()?.capabilities.includes(name) ?? false;
}

/**
 * The currency the signed-in person chose, from the backend. `null` for guests and for people who never chose: the existing default (a product's first price) applies.
 * Nothing is converted: it only picks WHICH of a product's own prices is shown first, and only if the product has one in that currency.
 */
export function usePreferredCurrency(): CurrencyCode | null {
  return useMe()?.preferences.currency ?? null;
}
