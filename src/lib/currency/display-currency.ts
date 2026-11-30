"use client";

import { useEffect, useSyncExternalStore } from "react";
import { type CurrencyCode, isSupportedCurrency } from "@/lib/money";

/** Display currency for the shop. Default HTG. Never a conversion rate. */
export const CURRENCY_STORAGE_KEY = "ana.currency";
export const CURRENCY_COOKIE = "ana_currency";

const listeners = new Set<() => void>();
let current: CurrencyCode = "HTG";
let hydrated = false;

function readStored(): CurrencyCode {
  try {
    const stored = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    if (stored && isSupportedCurrency(stored)) return stored;
  } catch {
    /* storage blocked */
  }
  const match = document.cookie.match(/(?:^|; )ana_currency=(HTG|USD)(?:;|$)/);
  return match && isSupportedCurrency(match[1]) ? match[1] : "HTG";
}

function emit() {
  listeners.forEach((listener) => listener());
}

/** Read localStorage/cookie once after mount so the server render stays HTG. */
export function hydrateDisplayCurrency() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  const next = readStored();
  if (next !== current) {
    current = next;
    emit();
  }
}

export function setDisplayCurrency(next: CurrencyCode) {
  current = next;
  hydrated = true;
  try {
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, next);
  } catch {
    /* storage blocked: the cookie still remembers the choice */
  }
  document.cookie = `${CURRENCY_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The currency the customer chose to see. HTG until the browser store is read. */
export function useDisplayCurrency(): CurrencyCode {
  const value = useSyncExternalStore(subscribe, () => current, () => "HTG" as CurrencyCode);
  useEffect(() => {
    hydrateDisplayCurrency();
  }, []);
  return value;
}
