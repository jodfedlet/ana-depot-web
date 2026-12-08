import { useSyncExternalStore } from "react";

/**
 * What the page knows about the network and saved copies, as a tiny external store (no context, no effects needed to read it).
 *  - `savedData`: the worker answered from its saved copy because the network failed (so what is shown may be old).
 */
export interface PwaState { savedData: boolean }

let state: PwaState = { savedData: false };
const listeners = new Set<() => void>();
export const getPwaState = () => state;
export function setPwaState(patch: Partial<PwaState>) {
  const next = { ...state, ...patch };
  if (next.savedData === state.savedData) return;
  state = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const usePwaState = () => useSyncExternalStore(subscribe, getPwaState, getPwaState);

// ---- network ---------------------------------------------------------------------------------------------------------------------------------
const subscribeOnline = (l: () => void) => {
  window.addEventListener("online", l);
  window.addEventListener("offline", l);
  return () => { window.removeEventListener("online", l); window.removeEventListener("offline", l); };
};
/** `navigator.onLine`: false is reliable ("no network"); true only means "a network interface exists". Server render assumes online. */
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

/**
 * True while catalog data on screen comes from the API right now: online AND not answered from the worker's saved copy.
 * When false, stock levels must not be presented as current ("availability not checked"); prices are labelled by the offline/saved-data strip.
 */
export const useCatalogIsLive = () => {
  const online = useOnline();
  const { savedData } = usePwaState();
  return online && !savedData;
};
