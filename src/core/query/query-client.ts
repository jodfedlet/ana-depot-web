import { QueryClient } from "@tanstack/react-query";
import type { AuthState } from "@/lib/auth/auth-store";

/**
 * Server-state policy of the whole application (TanStack Query). Conservative on purpose: stock, reservation status, balances and payments are the
 * backend's live truth, so nothing is considered fresh after it was received.
 *  - `staleTime: 0`: a remount or navigation shows the last answer immediately AND asks the API again; it is never trusted as current.
 *  - `retry: false`: transient GET failures are already retried by the HTTP client (src/lib/api/http.ts, bounded with jittered backoff); writes are never retried.
 *  - `refetchOnWindowFocus: false`: screens refresh on navigation and on their own "Refresh"/polling, as before; no surprise reloads under a form being edited.
 *  - `gcTime` 5 minutes, memory only: nothing is persisted to storage. Private data is dropped when the signed-in person changes (`clearOnIdentityChange`).
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 0, gcTime: 5 * 60_000, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: true },
      mutations: { retry: false },
    },
  });
}

export const queryClient = createQueryClient();

/**
 * Drops every cached answer when a KNOWN person signs out or another person signs in (shared computer): one person's reservations, profile or staff data
 * must never be shown to the next. The initial `loading -> signed_in/signed_out` resolution keeps the cache (nothing private was loaded before it).
 */
export function clearOnIdentityChange(
  client: QueryClient,
  store: { subscribe: (l: () => void) => () => void; getSnapshot: () => AuthState },
): () => void {
  let previous = store.getSnapshot().user?.id;
  return store.subscribe(() => {
    const state = store.getSnapshot();
    if (state.status === "loading") return;
    const current = state.user?.id;
    if (previous !== undefined && previous !== current) client.clear();
    previous = current;
  });
}
