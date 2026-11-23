import { describe, expect, it } from "vitest";
import { ACTIVATION_ATTEMPTS, createUpdateCoordinator, type UpdateDeps, type WorkerLike } from "./update";
import { UPDATE_IDLE_MS, UPDATE_RELOAD_COOLDOWN_MS } from "./update-policy";

/** A fake browser: a service-worker container, a registration, a clock, and the person's state. */
function world(opts: { controlled?: boolean; waiting?: boolean; hidden?: boolean } = {}) {
  const w = {
    now: 1_000_000,
    busy: false,
    hidden: opts.hidden ?? false,
    idleMs: 0,
    pathname: "/fr/products",
    stamp: null as number | null,
    reloads: 0,
    timers: [] as (() => void)[],
    skipWaiting: 0,
    controllerListeners: [] as (() => void)[],
    updateFound: [] as (() => void)[],
  };
  const worker: WorkerLike = { postMessage: (m) => { if ((m as { type: string }).type === "SKIP_WAITING") w.skipWaiting++; } };
  const container = { controller: opts.controlled === false ? null : {}, addEventListener: (_: "controllerchange", l: () => void) => { w.controllerListeners.push(l); } };
  const registration = { waiting: opts.waiting ? worker : (null as WorkerLike | null), installing: null as WorkerLike | null, addEventListener: (_: "updatefound", l: () => void) => { w.updateFound.push(l); } };
  const deps: UpdateDeps = {
    container, registration,
    isBusy: () => w.busy, idleMs: () => w.idleMs, pathname: () => w.pathname, hidden: () => w.hidden, now: () => w.now,
    reload: () => { w.reloads++; },
    later: (cb) => { w.timers.push(cb); },
    lastReload: { get: () => w.stamp, set: (at) => { w.stamp = at; } },
  };
  const coordinator = createUpdateCoordinator(deps);
  const controllerChange = () => w.controllerListeners.forEach((l) => l());
  /** A new version finishes installing and waits. */
  const newVersionWaits = () => {
    const installing: WorkerLike & { state: string; fire?: () => void } = { postMessage: worker.postMessage, state: "installing", addEventListener: (_t, l) => { installing.fire = l; } };
    registration.installing = installing;
    w.updateFound.forEach((l) => l());
    installing.state = "installed";
    registration.waiting = worker;
    installing.fire?.();
  };
  return { w, coordinator, controllerChange, newVersionWaits };
}

describe("silent application of a new deployment", () => {
  it("does nothing, and shows nothing, until a safe moment", () => {
    const { w, coordinator, newVersionWaits } = world();
    newVersionWaits();
    expect(w.skipWaiting).toBe(0);
    coordinator.tick(); // visible, not idle
    expect(w.skipWaiting).toBe(0);
    expect(w.reloads).toBe(0);
  });

  it("on a page change it activates the waiting version, then reloads once the version took over", () => {
    const { w, coordinator, controllerChange, newVersionWaits } = world();
    newVersionWaits();
    coordinator.routeChanged();
    expect(w.skipWaiting).toBe(1);
    expect(w.reloads).toBe(0); // not before the new worker controls the page
    controllerChange();
    expect(w.reloads).toBe(1);
    expect(w.stamp).toBe(w.now);
  });

  it("never activates or reloads while a business operation is in progress, and resumes when it ends", () => {
    const { w, coordinator, controllerChange, newVersionWaits } = world();
    newVersionWaits();
    w.busy = true; // a reservation / product save / typed form / upload
    coordinator.routeChanged();
    w.hidden = true;
    coordinator.visibilityChanged();
    w.idleMs = UPDATE_IDLE_MS * 3;
    coordinator.tick();
    expect(w.skipWaiting).toBe(0);
    expect(w.reloads).toBe(0);
    w.busy = false;
    coordinator.visibilityChanged();
    expect(w.skipWaiting).toBe(1);
    controllerChange();
    expect(w.reloads).toBe(1);
  });

  it("is applied when the tab goes to the background", () => {
    const { w, coordinator, controllerChange, newVersionWaits } = world();
    newVersionWaits();
    w.hidden = true;
    coordinator.visibilityChanged();
    expect(w.skipWaiting).toBe(1);
    controllerChange();
    expect(w.reloads).toBe(1);
  });

  it("is applied to a long-idle visible tab, but not to one that was just used", () => {
    const { w, coordinator, newVersionWaits } = world();
    newVersionWaits();
    w.idleMs = UPDATE_IDLE_MS - 1;
    coordinator.tick();
    expect(w.skipWaiting).toBe(0);
    w.idleMs = UPDATE_IDLE_MS;
    coordinator.tick();
    expect(w.skipWaiting).toBe(1);
  });

  it("a version already waiting when the page opens: applied if the tab is in the background, otherwise it waits for a safe moment", () => {
    const background = world({ waiting: true, hidden: true });
    expect(background.w.skipWaiting).toBe(1);
    const visible = world({ waiting: true });
    expect(visible.w.skipWaiting).toBe(0);
    visible.coordinator.routeChanged();
    expect(visible.w.skipWaiting).toBe(1);
  });

  it("another tab activated the new version: this tab reloads only at its own safe moment", () => {
    const { w, coordinator, controllerChange } = world();
    controllerChange(); // nobody here asked for it
    expect(w.reloads).toBe(0);
    w.busy = true;
    coordinator.routeChanged();
    expect(w.reloads).toBe(0); // typing a product description: left alone
    w.busy = false;
    coordinator.routeChanged();
    expect(w.reloads).toBe(1);
  });

  it("another tab's activation reloads a background tab right away when it is free", () => {
    const { w, controllerChange } = world();
    w.hidden = true;
    controllerChange();
    expect(w.reloads).toBe(1);
  });

  it("the very first worker taking control (first visit) is the install, not an update: no reload", () => {
    const { w, coordinator, controllerChange } = world({ controlled: false });
    controllerChange();
    coordinator.routeChanged();
    expect(w.reloads).toBe(0);
    // a later real update still works
    controllerChange();
    w.hidden = true;
    coordinator.visibilityChanged();
    expect(w.reloads).toBe(1);
  });

  it("never reloads on the reservation, payment and sign-in pages", () => {
    const { w, coordinator, controllerChange, newVersionWaits } = world();
    newVersionWaits();
    for (const p of ["/fr/reserve", "/ht/reservations/ANA-1", "/fr/auth/login"]) {
      w.pathname = p;
      coordinator.routeChanged();
      w.hidden = true;
      coordinator.visibilityChanged();
      w.hidden = false;
    }
    expect(w.skipWaiting).toBe(0);
    controllerChange();
    expect(w.reloads).toBe(0);
    w.pathname = "/fr/cart"; // the person leaves the sensitive page: now it is free
    coordinator.routeChanged();
    expect(w.reloads).toBe(1);
  });

  it("reloads at most once per page load, and not again within the cooldown of the last reload (no loop)", () => {
    const { w, coordinator, controllerChange, newVersionWaits } = world();
    newVersionWaits();
    coordinator.routeChanged();
    controllerChange();
    coordinator.routeChanged();
    coordinator.tick();
    controllerChange();
    expect(w.reloads).toBe(1);

    // the next page load (a fresh coordinator) finds another version straight away: the stamp from the previous reload holds it back
    const next = world();
    next.w.stamp = w.stamp;
    next.w.now = w.now + 5_000;
    next.newVersionWaits();
    next.coordinator.routeChanged();
    expect(next.w.skipWaiting).toBe(0);
    next.w.now = w.now + UPDATE_RELOAD_COOLDOWN_MS;
    next.coordinator.routeChanged();
    expect(next.w.skipWaiting).toBe(1);
  });

  it("asks for activation only once, however many safe moments follow", () => {
    const { w, coordinator, newVersionWaits } = world();
    newVersionWaits();
    coordinator.routeChanged();
    coordinator.routeChanged();
    w.hidden = true;
    coordinator.visibilityChanged();
    expect(w.skipWaiting).toBe(1);
  });

  it("asks again when the browser postpones activation, a bounded number of times", () => {
    const { w, coordinator, newVersionWaits } = world();
    newVersionWaits();
    coordinator.routeChanged();
    expect(w.skipWaiting).toBe(1);
    for (let i = 0; i < 10; i++) w.timers.shift()?.(); // the browser never activates it
    expect(w.skipWaiting).toBe(ACTIVATION_ATTEMPTS);
  });

  it("stops asking once the new version took over", () => {
    const { w, coordinator, controllerChange, newVersionWaits } = world();
    newVersionWaits();
    coordinator.routeChanged();
    controllerChange();
    w.timers.shift()?.();
    expect(w.skipWaiting).toBe(1);
  });
});
