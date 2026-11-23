import { canApplyUpdate, type UpdateTrigger } from "./update-policy";

/**
 * Silent application of a new deployment. The service worker installs a new version and WAITS (so an open page keeps the assets it was built with);
 * this coordinator activates it, and reloads the page onto it, only when `canApplyUpdate` says it costs nothing. There is no banner, no button, no question.
 *
 *   new worker waiting ──(safe moment)──▶ SKIP_WAITING ──▶ controllerchange ──(still safe)──▶ one reload
 *
 * Another tab may activate the new worker first; this tab then only learns it through `controllerchange` and reloads at ITS next safe moment, never at once.
 */
export interface WorkerLike { postMessage(message: unknown): void; state?: string; addEventListener?(type: string, listener: () => void): void }
export interface ContainerLike {
  controller: unknown;
  addEventListener(type: "controllerchange", listener: () => void): void;
}
export interface RegistrationLike {
  waiting: WorkerLike | null;
  installing: WorkerLike | null;
  addEventListener(type: "updatefound", listener: () => void): void;
}
export interface UpdateDeps {
  container: ContainerLike;
  registration: RegistrationLike;
  isBusy: () => boolean;
  idleMs: () => number;
  pathname: () => string;
  hidden: () => boolean;
  now: () => number;
  reload: () => void;
  /** `setTimeout`, injectable for tests. */
  later: (callback: () => void, ms: number) => void;
  /** Time (ms epoch) of the last automatic reload in this tab session; survives the reload itself. */
  lastReload: { get: () => number | null; set: (at: number) => void };
}

/** A browser can postpone activating a waiting worker (it hands over when the old worker is idle): ask again, a few times, never for ever. */
export const ACTIVATION_RETRY_MS = 8_000;
export const ACTIVATION_ATTEMPTS = 4;

export interface UpdateCoordinator {
  /** The person moved to another page. */
  routeChanged(): void;
  /** Tab went to the background (or came back): background is a safe moment. */
  visibilityChanged(): void;
  /** Periodic check: a visible tab nobody touches is updated too. */
  tick(): void;
}

export function createUpdateCoordinator(deps: UpdateDeps): UpdateCoordinator {
  const { container, registration: reg } = deps;
  let wasControlled = !!container.controller;
  let waiting = false;
  let activating = false;
  let needsReload = false;
  let reloaded = false;
  let attempts = 0;

  const sinceLastReload = () => { const at = deps.lastReload.get(); return at === null ? null : deps.now() - at; };
  const allowed = (trigger: UpdateTrigger) =>
    canApplyUpdate({ trigger, pathname: deps.pathname(), busy: deps.isBusy(), sinceLastReloadMs: sinceLastReload(), idleMs: deps.idleMs() });

  function evaluate(trigger: UpdateTrigger) {
    if (reloaded) return;
    if (needsReload) {
      if (!allowed(trigger)) return;
      reloaded = true; // one reload per page load, whatever happens next
      deps.lastReload.set(deps.now());
      deps.reload();
      return;
    }
    if (waiting && !activating && reg.waiting) {
      if (!allowed(trigger)) return;
      activating = true;
      requestActivation();
    }
  }

  function requestActivation() {
    if (needsReload || reloaded || !reg.waiting || attempts >= ACTIVATION_ATTEMPTS) return; // took over, or gave up (the browser still activates it when every tab is closed)
    attempts++;
    reg.waiting.postMessage({ type: "SKIP_WAITING" });
    deps.later(requestActivation, ACTIVATION_RETRY_MS);
  }

  container.addEventListener("controllerchange", () => {
    // The very first worker taking control of a never-controlled page is the install, not an update: nothing to reload.
    if (!wasControlled) { wasControlled = true; return; }
    needsReload = true;
    // If we asked for it a moment ago the safe moment still holds; if another tab did, wait for ours (or reload now when the tab is hidden).
    evaluate(activating ? "continue" : deps.hidden() ? "hidden" : "idle");
  });

  const flag = () => {
    if (reg.waiting && container.controller) {
      waiting = true;
      if (deps.hidden()) evaluate("hidden");
    }
  };
  flag();
  reg.addEventListener("updatefound", () => {
    const worker = reg.installing;
    worker?.addEventListener?.("statechange", () => { if (worker.state === "installed") flag(); });
  });

  return {
    routeChanged: () => evaluate("route-change"),
    visibilityChanged: () => { if (deps.hidden()) evaluate("hidden"); },
    tick: () => evaluate("idle"),
  };
}
