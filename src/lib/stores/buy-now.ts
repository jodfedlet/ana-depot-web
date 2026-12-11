import { useSyncExternalStore } from "react";
import type { CartLine } from "../cart";

/**
 * "Buy now": the single article a customer takes straight to checkout, without touching their cart. Tab-scoped (sessionStorage) and temporary, like the cart it is never
 * a source of truth: the checkout re-reads price and stock from the API and the server prices the order.
 */
const KEY = "ana.buy-now.v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; line: CartLine | null } = { raw: null, line: null };

const snapshot = (): CartLine | null => {
  let raw: string | null = null;
  try { raw = window.sessionStorage.getItem(KEY); } catch { return cache.line; }
  if (raw !== cache.raw) {
    let line: CartLine | null = null;
    try { line = raw ? (JSON.parse(raw) as CartLine) : null; } catch { line = null; }
    cache = { raw, line };
  }
  return cache.line;
};

export function setBuyNow(line: CartLine | null) {
  try {
    if (line) window.sessionStorage.setItem(KEY, JSON.stringify(line));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    cache = { raw: null, line }; // storage blocked: kept for this page only
  }
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useBuyNow = (): CartLine | null => useSyncExternalStore(subscribe, snapshot, () => null);
