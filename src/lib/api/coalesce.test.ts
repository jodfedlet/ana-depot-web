import { describe, expect, it, vi } from "vitest";
import { ABORT_GRACE_MS, createCoalescer, requestKey } from "./coalesce";

const deferred = <T,>() => { let resolve!: (v: T) => void; let reject!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("request coalescing", () => {
  it("shares one in-flight request between identical callers and keeps nothing afterwards", async () => {
    const c = createCoalescer();
    const d = deferred<string>();
    const load = vi.fn(() => d.promise);
    const a = c.share("k", load), b = c.share("k", load);
    expect(load).toHaveBeenCalledOnce();
    d.resolve("ok");
    expect(await Promise.all([a, b])).toEqual(["ok", "ok"]);
    expect(c.pending()).toBe(0);
    await c.share("k", async () => "again");     // a later call is a NEW request: no cache
    expect(load).toHaveBeenCalledOnce();
  });
  it("different keys are different requests, and a failure reaches every waiter", async () => {
    const c = createCoalescer();
    const d = deferred<string>();
    const a = c.share("a", () => d.promise), b = c.share("a", () => d.promise), other = c.share("b", async () => "b");
    d.reject(new Error("boom"));
    await expect(a).rejects.toThrow("boom");
    await expect(b).rejects.toThrow("boom");
    expect(await other).toBe("b");
  });
  it("a caller that aborts stops waiting at once but does not cancel the others", async () => {
    const c = createCoalescer();
    const d = deferred<string>();
    let seen: AbortSignal | undefined;
    const load = (s: AbortSignal) => { seen = s; return d.promise; };
    const one = new AbortController();
    const a = c.share("k", load, one.signal), b = c.share("k", load);
    one.abort();
    await expect(a).rejects.toMatchObject({ name: "AbortError" });
    await sleep(ABORT_GRACE_MS + 30);
    expect(seen?.aborted).toBe(false);
    d.resolve("ok");
    expect(await b).toBe("ok");
  });
  it("cancels the shared request only when nobody is left, after a grace period; a remount in the same tick rejoins it", async () => {
    const c = createCoalescer();
    let signal: AbortSignal | undefined;
    const d = deferred<string>();
    const load = vi.fn((s: AbortSignal) => { signal = s; return d.promise; });
    const first = new AbortController();
    const p1 = c.share("k", load, first.signal);
    p1.catch(() => undefined);
    first.abort();                                  // StrictMode: effect cleanup...
    const second = new AbortController();
    const p2 = c.share("k", load, second.signal);   // ...and the effect runs again at once
    expect(load).toHaveBeenCalledOnce();
    await sleep(ABORT_GRACE_MS + 30);
    expect(signal?.aborted).toBe(false);
    d.resolve("ok");
    expect(await p2).toBe("ok");
    // nobody left: the request is cancelled after the grace period
    const e = deferred<string>();
    let s2: AbortSignal | undefined;
    const lone = new AbortController();
    const p3 = c.share("z", (s) => { s2 = s; return e.promise; }, lone.signal);
    p3.catch(() => undefined);
    lone.abort();
    await sleep(ABORT_GRACE_MS + 30);
    expect(s2?.aborted).toBe(true);
  });
  it("an already-aborted caller never starts a request", async () => {
    const c = createCoalescer();
    const load = vi.fn(async () => "x");
    const ac = new AbortController(); ac.abort();
    await expect(c.share("k", load, ac.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(load).not.toHaveBeenCalled();
  });
});

describe("requestKey", () => {
  it("is independent of parameter order and ignores undefined values", () => {
    expect(requestKey("/r", { size: 5, status: "PENDING_REVIEW", sort: "OLDEST" })).toBe(requestKey("/r", { sort: "OLDEST", status: "PENDING_REVIEW", size: 5 }));
    expect(requestKey("/reports/overview", { from: undefined, to: undefined })).toBe(requestKey("/reports/overview", {}));
    expect(requestKey("/r", { size: 4 })).not.toBe(requestKey("/r", { size: 5 }));
  });
});
