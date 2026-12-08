import { describe, expect, it } from "vitest";
import type { AuthState } from "@/lib/auth/auth-store";
import { clearOnIdentityChange, createQueryClient } from "./query-client";

const fakeStore = (initial: AuthState) => {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    subscribe: (l: () => void) => { listeners.add(l); return () => listeners.delete(l); },
    getSnapshot: () => state,
    set: (next: AuthState) => { state = next; listeners.forEach((l) => l()); },
  };
};
const user = (id: string) => ({ status: "signed_in", user: { id } }) as unknown as AuthState;
const signedOut = { status: "signed_out", user: null } as unknown as AuthState;
const loading = { status: "loading", user: null } as unknown as AuthState;

describe("query cache and identity", () => {
  it("never trusts cached server state as fresh and never retries in the cache layer", () => {
    const d = createQueryClient().getDefaultOptions();
    expect(d.queries?.staleTime).toBe(0);
    expect(d.queries?.retry).toBe(false);
    expect(d.mutations?.retry).toBe(false);
  });
  it("keeps the cache through the first session resolution, clears it on sign-out and on a different person", () => {
    const client = createQueryClient();
    const store = fakeStore(loading);
    const stop = clearOnIdentityChange(client, store);
    client.setQueryData(["api", "x"], 1);
    store.set(user("a"));
    expect(client.getQueryData(["api", "x"])).toBe(1);
    store.set(user("a"));
    expect(client.getQueryData(["api", "x"])).toBe(1);
    store.set(signedOut);
    expect(client.getQueryData(["api", "x"])).toBeUndefined();
    store.set(user("b"));
    client.setQueryData(["admin", "y"], 2);
    store.set(user("c"));
    expect(client.getQueryData(["admin", "y"])).toBeUndefined();
    stop();
  });
});
