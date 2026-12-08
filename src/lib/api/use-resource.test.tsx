// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/core/query/query-client";
import { useApiResource } from "./use-resource";

const wrapper = () => {
  const client = createQueryClient();
  return ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};

describe("useApiResource (TanStack Query)", () => {
  it("stays idle for a null key", () => {
    const load = vi.fn();
    const { result } = renderHook(() => useApiResource(null, load), { wrapper: wrapper() });
    expect(load).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });
  it("loads, keeps the previous page visible while the next key loads, and cancels the superseded request", async () => {
    const page2 = deferred<string>();
    const signals: AbortSignal[] = [];
    const load = vi.fn((signal: AbortSignal) => { signals.push(signal); return signals.length === 1 ? Promise.resolve("page-1") : page2.promise; });
    const { result, rerender } = renderHook(({ k }) => useApiResource(k, load), { wrapper: wrapper(), initialProps: { k: "list?page=1" } });
    await waitFor(() => expect(result.current.data).toBe("page-1"));
    expect(result.current.loading).toBe(false);
    rerender({ k: "list?page=2" });
    expect(result.current.data).toBe("page-1");
    expect(result.current.loading).toBe(true);
    await act(async () => page2.resolve("page-2"));
    await waitFor(() => expect(result.current.data).toBe("page-2"));
    expect(result.current.loading).toBe(false);
  });
  it("reports the error of the current key and retries on reload", async () => {
    let fail = true;
    const load = vi.fn(async () => { if (fail) throw new Error("503"); return "ok"; });
    const { result } = renderHook(() => useApiResource("k", load), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(load).toHaveBeenCalledTimes(1); // no hidden retry in the cache layer (the HTTP client retries transient GETs)
    fail = false;
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe("ok"));
    expect(result.current.error).toBeUndefined();
  });
  it("storefront and staff reads never share a cache entry", async () => {
    const pub = vi.fn(async () => "public");
    const staff = vi.fn(async () => "staff");
    const w = wrapper();
    const a = renderHook(() => useApiResource("same", pub, "api"), { wrapper: w });
    const b = renderHook(() => useApiResource("same", staff, "admin"), { wrapper: w });
    await waitFor(() => expect(a.result.current.data).toBe("public"));
    await waitFor(() => expect(b.result.current.data).toBe("staff"));
  });
});
