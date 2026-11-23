import { describe, expect, it } from "vitest";
import { holdUpdates, installBusyTracking, isDirtyField, isMutation, type ActivityWindow, type FieldLike } from "./busy";

const field = (over: Partial<FieldLike> = {}): FieldLike => ({ tagName: "INPUT", type: "text", value: "Chaise en bois", isConnected: true, closest: () => null, ...over });

/** A fake window: a controllable fetch and a way to fire events. */
function fakeWindow() {
  const listeners = new Map<string, ((e: Event) => void)[]>();
  const pending: { resolve: (r: Response) => void; reject: (e: unknown) => void; method: string }[] = [];
  const win: ActivityWindow = {
    fetch: ((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve, reject) => { pending.push({ resolve, reject, method: init?.method ?? "GET" }); })) as typeof fetch,
    addEventListener: (type, l) => { listeners.set(type, [...(listeners.get(type) ?? []), l]); },
  };
  const fire = (type: string, target?: unknown) => (listeners.get(type) ?? []).forEach((l) => l({ target } as unknown as Event));
  return { win, fire, pending };
}

describe("what counts as 'the person is busy'", () => {
  it("classifies writes", () => {
    for (const m of ["POST", "put", "PATCH", "DELETE"]) expect(isMutation(m)).toBe(true);
    for (const m of ["GET", "head", "OPTIONS", undefined, null, ""]) expect(isMutation(m)).toBe(false);
  });

  it("typed text in a connected field is unsaved work; empty, detached, search and opted-out fields are not", () => {
    expect(isDirtyField(field())).toBe(true);
    expect(isDirtyField(field({ tagName: "TEXTAREA", type: undefined }))).toBe(true);
    expect(isDirtyField(field({ value: "   " }))).toBe(false);
    expect(isDirtyField(field({ isConnected: false }))).toBe(false);
    expect(isDirtyField(field({ type: "search" }))).toBe(false);
    expect(isDirtyField(field({ type: "checkbox", value: "on" }))).toBe(false);
    expect(isDirtyField(field({ closest: () => ({}) }))).toBe(false);
  });

  it("a write in flight is busy until it settles, success or failure; reads are not", async () => {
    const { win, pending } = fakeWindow();
    const tracker = installBusyTracking(win);
    void win.fetch("/api/v1/products");
    expect(tracker.isBusy()).toBe(false);
    const write = win.fetch("/api/v1/reservations", { method: "POST" });
    expect(tracker.isBusy()).toBe(true);
    pending[1].resolve(new Response("{}"));
    await write;
    expect(tracker.isBusy()).toBe(false);
    const failing = win.fetch("/api/v1/admin/products", { method: "PUT" });
    expect(tracker.isBusy()).toBe(true);
    pending[2].reject(new Error("network"));
    await failing.catch(() => undefined);
    await Promise.resolve();
    expect(tracker.isBusy()).toBe(false);
  });

  it("text typed into a form blocks until the field is emptied or leaves the page", () => {
    const { win, fire } = fakeWindow();
    const tracker = installBusyTracking(win);
    const f = field({ value: "" });
    fire("input", f);
    expect(tracker.isBusy()).toBe(false);
    f.value = "Prix de gros";
    expect(tracker.isBusy()).toBe(true);
    f.isConnected = false; // the page changed
    expect(tracker.isBusy()).toBe(false);
  });

  it("explicit holds (uploads, unsaved-changes guard) block until released, even if released twice", () => {
    const { win } = fakeWindow();
    const tracker = installBusyTracking(win);
    const a = holdUpdates("upload");
    const b = holdUpdates("unsaved-changes");
    expect(tracker.isBusy()).toBe(true);
    a(); a();
    expect(tracker.isBusy()).toBe(true);
    b();
    expect(tracker.isBusy()).toBe(false);
  });

  it("tracks idleness from clicks and key presses, and installs only once per window", () => {
    const { win, fire } = fakeWindow();
    let now = 0;
    const tracker = installBusyTracking(win, () => now);
    expect(installBusyTracking(win)).toBe(tracker);
    now = 10_000;
    expect(tracker.idleMs()).toBe(10_000);
    fire("keydown");
    expect(tracker.idleMs()).toBe(0);
  });
});
