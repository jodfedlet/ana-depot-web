/**
 * Shares ONE in-flight request between callers that ask for exactly the same thing at the same time.
 *
 * Why: the administration shell (sidebar counters, bell) and the page it hosts load overlapping data in the same commit (`reports/overview`, the pending list), and React's
 * development double-mount (and any quick remount) repeats every effect. Without this each of them is a separate HTTP request with its own SQL.
 *
 * What it is NOT: a cache. Nothing is kept after the request settles, so every later call (Refresh, polling, navigation back) goes to the server and data is never stale.
 *
 * Aborts: a caller that aborts stops waiting at once (its promise rejects with an `AbortError`); the shared request itself is cancelled only when NO caller is left, and only after
 * a short grace period — a component that unmounts and mounts again in the same tick (StrictMode, a key change) rejoins the request instead of cancelling and resending it.
 */
export const ABORT_GRACE_MS = 50;

interface Entry<T> { promise: Promise<T>; controller: AbortController; waiting: number; timer: ReturnType<typeof setTimeout> | null }

const abortError = () => new DOMException("The operation was aborted.", "AbortError");

export function createCoalescer() {
  const inflight = new Map<string, Entry<unknown>>();

  function share<T>(key: string, load: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(abortError());
    let entry = inflight.get(key) as Entry<T> | undefined;
    if (!entry) {
      const controller = new AbortController();
      const created: Entry<T> = { controller, waiting: 0, timer: null, promise: undefined as unknown as Promise<T> };
      created.promise = load(controller.signal).finally(() => {
        if (created.timer) clearTimeout(created.timer);
        if (inflight.get(key) === created) inflight.delete(key);
      });
      created.promise.catch(() => undefined); // every waiter handles its own rejection; this keeps the shared promise itself from being reported as unhandled
      inflight.set(key, created as Entry<unknown>);
      entry = created;
    }
    const shared = entry;
    shared.waiting += 1;
    if (shared.timer) { clearTimeout(shared.timer); shared.timer = null; }

    return new Promise<T>((resolve, reject) => {
      let done = false;
      const leave = () => {
        if (done) return;
        done = true;
        signal?.removeEventListener("abort", onAbort);
        shared.waiting -= 1;
        if (shared.waiting === 0) shared.timer = setTimeout(() => { if (shared.waiting === 0) shared.controller.abort(); }, ABORT_GRACE_MS);
      };
      const onAbort = () => { leave(); reject(abortError()); };
      signal?.addEventListener("abort", onAbort, { once: true });
      shared.promise.then(
        (value) => { if (!done) { done = true; signal?.removeEventListener("abort", onAbort); shared.waiting -= 1; resolve(value); } },
        (error: unknown) => { if (!done) { done = true; signal?.removeEventListener("abort", onAbort); shared.waiting -= 1; reject(error); } },
      );
    });
  }

  return { share, pending: () => inflight.size };
}

/** Stable key for a GET: the path plus its query parameters in a fixed order (undefined values are not sent, so they do not count). */
export function requestKey(path: string, query?: Record<string, string | number | boolean | string[] | undefined>): string {
  const parts = Object.entries(query ?? {})
    .filter(([, v]) => v !== undefined)
    .flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x] as const) : [[k, String(v)] as const]))
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : av > bv ? 1 : 0) : a < b ? -1 : 1))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `${path}?${parts.join("&")}` : path;
}
