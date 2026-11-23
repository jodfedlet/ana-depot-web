/**
 * "Is the person in the middle of something?" — the one question the silent update asks before it may reload the page (see update-policy.ts).
 *
 * Three sources, none of which needs the feature screens to cooperate:
 *  1. writes in flight: every non-GET `fetch` is counted while pending (a reservation, a payment, a product save, a stock change…);
 *  2. typed text: a text field / textarea / select that received input and still holds a value (a cleared search box or a field that left the page does not count);
 *  3. explicit holds: `holdUpdates()` for what the first two cannot see (an XMLHttpRequest upload, the admin "unsaved changes" guard).
 * Also records the last interaction so an idle tab can be told apart from a busy one.
 */

const holds = new Map<number, string>();
let nextHold = 1;

/** Declares "do not reload now"; call the returned function when done (safe to call twice). */
export function holdUpdates(reason: string): () => void {
  const id = nextHold++;
  holds.set(id, reason);
  return () => { holds.delete(id); };
}

export const isMutation = (method: string | undefined | null): boolean => !["GET", "HEAD", "OPTIONS", ""].includes((method ?? "GET").toUpperCase());

/** The few DOM members the dirty-field rule reads (so the rule is testable without a browser). */
export interface FieldLike { tagName: string; type?: string; value?: string; isConnected: boolean; closest?: (selector: string) => unknown }

const TEXT_TYPES = new Set(["text", "email", "tel", "number", "password", "url", "date", "datetime-local", "time", "month", "week", ""]);

/** A field that carries unsaved typing. Search boxes and anything marked `data-update-safe` never block an update. */
export function isDirtyField(el: FieldLike): boolean {
  if (!el.isConnected) return false;
  const tag = el.tagName.toUpperCase();
  const type = (el.type ?? "").toLowerCase();
  const text = tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && TEXT_TYPES.has(type));
  if (!text || !(el.value ?? "").trim()) return false;
  if (el.closest?.('[data-update-safe], [role="search"], [type="search"]')) return false;
  return true;
}

export interface ActivityWindow {
  fetch: typeof fetch;
  addEventListener(type: string, listener: (event: Event) => void, options?: boolean | AddEventListenerOptions): void;
}

export interface BusyTracker { isBusy(): boolean; idleMs(): number }

/** Installs the counters on `win` (once per window; idempotent). Returns the tracker the update coordinator reads. */
export function installBusyTracking(win: ActivityWindow, now: () => number = Date.now): BusyTracker {
  const existing = (win as unknown as { __anaBusy?: BusyTracker }).__anaBusy;
  if (existing) return existing;

  let inFlight = 0;
  let lastInteraction = now();
  const touched = new Set<FieldLike>();

  const original = win.fetch;
  win.fetch = function patched(this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const method = init?.method ?? (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET");
    if (!isMutation(method)) return original.call(win, input, init);
    inFlight++;
    const done = () => { inFlight = Math.max(0, inFlight - 1); };
    const pending = original.call(win, input, init);
    pending.then(done, done);
    return pending;
  } as typeof fetch;

  const seen = () => { lastInteraction = now(); };
  win.addEventListener("pointerdown", seen, true);
  win.addEventListener("keydown", seen, true);
  win.addEventListener("input", (event) => {
    seen();
    const target = event.target as unknown as FieldLike | null;
    if (target && typeof target.tagName === "string") touched.add(target);
  }, true);

  const tracker: BusyTracker = {
    isBusy() {
      if (inFlight > 0 || holds.size > 0) return true;
      for (const el of touched) {
        if (!el.isConnected) touched.delete(el);
        else if (isDirtyField(el)) return true;
      }
      return false;
    },
    idleMs: () => now() - lastInteraction,
  };
  (win as unknown as { __anaBusy?: BusyTracker }).__anaBusy = tracker;
  return tracker;
}
