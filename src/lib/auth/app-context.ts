import { type Me, parseMe } from "./me";

/**
 * The APPLICATION CONTEXT of the signed-in person: what Ana Dépôt (the backend) says about them. Supabase only proves identity; the profile, the preferences, the account
 * status and the capabilities all come from `GET /api/v1/me`, loaded ONCE per signed-in user and kept here (an external store like `auth-store`, not React state).
 *
 *   loading      the session is not confirmed yet, or it is and the context is being loaded: nothing protected is shown
 *   guest        nobody is signed in: the storefront works as it always did (guest cart, guest reservation, default currency)
 *   ready        the API answered: `me` is the context
 *   suspended    the API answered and says the store suspended this account: `me` is there to explain, nothing is offered
 *   unauthorized the API rejected the token (expired / invalid): never treated as signed in; the user is asked to sign in again
 *   unavailable  the API could not be reached or answered something unreadable: NOTHING is granted, the screens offer a retry
 *
 * Requests are not repeated for nothing: one load per user id, shared by every component; a token refresh keeps the context unless it is older than `MAX_AGE_MS`; the
 * context is dropped the moment the session ends or the user changes. A failed REFRESH of an existing context keeps the previous answer (the API enforces everything anyway)
 * except a 401, which always ends it. Display only: the backend authorizes every request itself.
 */
export type AppContextState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "ready"; me: Me }
  | { status: "suspended"; me: Me }
  | { status: "unauthorized" }
  | { status: "unavailable" };

export type AuthSnapshot = { status: "loading" | "signed_out" | "signed_in"; user: { id: string } | null };
export type ContextFetch = () => Promise<unknown>;

/** Keep a loaded context this long across token refreshes (one load per user per page load otherwise, plus an explicit `refresh()`). */
export const MAX_AGE_MS = 5 * 60_000;

const LOADING: AppContextState = { status: "loading" };
const GUEST: AppContextState = { status: "guest" };

const isUnauthorized = (e: unknown) => {
  const p = (e as { problem?: { status?: number; code?: string } } | null)?.problem;
  return p?.status === 401 || p?.code === "session_expired" || p?.code === "unauthenticated";
};

export interface AuthSource {
  subscribe(listener: () => void): () => void;
  getSnapshot(): AuthSnapshot;
}

export function createAppContextStore(auth: AuthSource, load: ContextFetch, now: () => number = Date.now) {
  let state: AppContextState = LOADING;
  let userId: string | null = null;
  let loadedAt = 0;
  let inFlight: { userId: string; promise: Promise<void> } | null = null;
  let generation = 0;
  let unsubscribe: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const set = (next: AppContextState) => { state = next; listeners.forEach((l) => l()); };

  const run = (id: string): Promise<void> => {
    if (inFlight?.userId === id) return inFlight.promise;
    const mine = ++generation;
    const promise: Promise<void> = (async () => {
      try {
        const me = parseMe(await load());
        if (mine !== generation) return;                       // the user changed or signed out meanwhile: this answer is not theirs
        if (!me || me.userId !== id) throw new Error("unreadable");   // a body we cannot read, or someone else's, grants nothing
        loadedAt = now();
        set(me.accountStatus === "SUSPENDED" ? { status: "suspended", me } : { status: "ready", me });
      } catch (e) {
        if (mine !== generation) return;
        if (isUnauthorized(e)) set({ status: "unauthorized" });
        else if (state.status !== "ready" && state.status !== "suspended") set({ status: "unavailable" });   // keep an existing answer on a failed refresh
      } finally {
        queueMicrotask(() => { if (inFlight?.promise === promise) inFlight = null; });
      }
    })();
    inFlight = { userId: id, promise };
    return promise;
  };

  const sync = () => {
    const a = auth.getSnapshot();
    if (a.status === "loading") return;   // not confirmed yet: keep what is shown (loading at first)
    if (a.status === "signed_out" || !a.user) {
      generation++;
      inFlight = null;
      userId = null;
      loadedAt = 0;
      if (state !== GUEST) set(GUEST);
      return;
    }
    const id = a.user.id;
    if (userId !== id) {
      generation++;
      inFlight = null;
      userId = id;
      loadedAt = 0;
      set(LOADING);
      void run(id);
      return;
    }
    // same user (token refresh, USER_UPDATED): reload only when the answer is old, or when the last attempt left nothing usable
    const usable = state.status === "ready" || state.status === "suspended";
    if (!inFlight && (!usable || now() - loadedAt > MAX_AGE_MS)) {
      if (!usable) set(LOADING);
      void run(id);
    }
  };

  const start = () => {
    if (unsubscribe) return;
    unsubscribe = auth.subscribe(sync);
    sync();
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      start();
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => state,
    getServerSnapshot: (): AppContextState => LOADING,
    /** Load the context again now (after a change made elsewhere, or the "Try again" button). Shares an in-flight load. */
    refresh(): Promise<void> {
      const a = auth.getSnapshot();
      if (a.status !== "signed_in" || !a.user) return Promise.resolve();
      return run(a.user.id);
    },
    /** The API confirmed new preferences: show them at once, without another round trip. */
    applyPreferences(preferences: Me["preferences"]) {
      if (state.status === "ready") set({ status: "ready", me: { ...state.me, preferences } });
    },
  };
}
