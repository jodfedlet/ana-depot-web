import { appEnv } from "@/core/config/env";
import { installBusyTracking } from "./busy";
import { setPwaState } from "./store";
import { createUpdateCoordinator, type UpdateCoordinator } from "./update";

/**
 * Service worker lifecycle for the page (production builds only: a worker would fight hot reload in the Vite dev server).
 * The worker itself is `src/pwa/sw.js` served at `/sw.js`; see docs/pwa.md.
 */
const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && window.isSecureContext;

let coordinator: UpdateCoordinator | null = null;
let started = false;
const RELOAD_STAMP = "ana.pwa.last-auto-reload";

/** Time of the last automatic update reload in this tab session (survives the reload itself, so a reload loop is impossible). */
const lastReload = {
  get: (): number | null => { try { const n = Number(window.sessionStorage.getItem(RELOAD_STAMP)); return n > 0 ? n : null; } catch { return null; } },
  set: (at: number) => { try { window.sessionStorage.setItem(RELOAD_STAMP, String(at)); } catch { /* storage blocked: the once-per-page-load guard still applies */ } },
};

export async function registerServiceWorker(): Promise<void> {
  if (started || !supported() || !import.meta.env.PROD) return;
  started = true;
  const wasControlled = !!navigator.serviceWorker.controller;
  const busy = installBusyTracking(window);

  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const type = (event.data as { type?: string } | null)?.type;
    if (type === "SERVED_FROM_CACHE") setPwaState({ savedData: true });
    if (type === "STATUS" && (event.data as { stale?: boolean }).stale) setPwaState({ savedData: true });
  });
  let reg: ServiceWorkerRegistration | undefined;
  try {
    reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  } catch {
    return; // no worker: the site works exactly as before
  }
  if (!reg) return; // some environments (a browser with workers blocked) resolve to nothing instead of rejecting
  const registration = reg;

  // A new deployment is applied silently, at a moment that cannot cost the person any work (docs/pwa.md, "Updates").
  const update = createUpdateCoordinator({
    container: navigator.serviceWorker,
    registration,
    isBusy: busy.isBusy,
    idleMs: busy.idleMs,
    pathname: () => window.location.pathname,
    hidden: () => document.visibilityState === "hidden",
    now: Date.now,
    reload: () => window.location.reload(),
    later: (callback, ms) => { window.setTimeout(callback, ms); },
    lastReload,
  });
  coordinator = update;

  // Look for a new version when the tab comes back, hourly, and (below) every 30 s the idle rule is re-evaluated: a long-lived installed app must not stay old.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void registration.update().catch(() => {});
    update.visibilityChanged();
  });
  window.setInterval(() => { void registration.update().catch(() => {}); }, 60 * 60 * 1000);
  window.setInterval(() => update.tick(), 30 * 1000);

  const ready = await navigator.serviceWorker.ready;
  ready.active?.postMessage({ type: "PING" });
  if (!wasControlled) {
    // First visit: this page was loaded before the worker existed, so tell it what the page already loaded (it only keeps what its rules allow).
    // Hashed assets, plus the catalog reads of this page (the worker re-reads those anonymously and keeps only its allow-listed public catalog paths).
    const apiOrigin = (() => { try { return appEnv().apiBaseUrl ? new URL(appEnv().apiBaseUrl as string).origin : null; } catch { return null; } })();
    const urls = performance.getEntriesByType("resource").map((e) => e.name).filter((n) => {
      const u = new URL(n);
      return (u.origin === window.location.origin && u.pathname.startsWith("/assets/")) || (u.origin === apiOrigin && /^\/api\/v1\/(products|categories)(\/|$)/.test(u.pathname));
    });
    ready.active?.postMessage({ type: "CACHE_LOADED", urls, page: window.location.href });
  }
}

/** The person moved to another page (called by the runtime on every route change): a safe moment to apply a waiting update. */
export function notifyRouteChange(): void {
  coordinator?.routeChanged();
}

/**
 * Session ended (sign-out, expired session): forget every saved page and catalog answer. Done twice on purpose: the page deletes the caches itself
 * (works without a controlling worker) and the worker is told too. Best effort, never throws.
 */
export async function purgePrivateCaches(): Promise<void> {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "PURGE_PRIVATE" });
    if (typeof caches === "undefined") return;
    const names = await caches.keys();
    await Promise.all(names.filter((n) => /^ana-.+-(pages|api)$/.test(n)).map((n) => caches.delete(n)));
  } catch {
    /* nothing more to do */
  }
}
