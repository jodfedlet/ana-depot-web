import { describe, expect, it, vi } from "vitest";
import { type AuthSnapshot, MAX_AGE_MS, createAppContextStore } from "./app-context";
import { parseMe } from "./me";

/** The application-context store with a fake session and a fake API (MOCKED: these tests prove the lifecycle rules, not the backend). */
const body = (userId: string, over: Record<string, unknown> = {}) => ({
  userId, email: `${userId}@example.test`, emailVerified: true, staff: false, permissions: [], customerProfileId: null, accountStatus: "ACTIVE",
  profile: { displayName: "Marie Joseph", firstName: "Marie", lastName: "Joseph", avatarUrl: null, complete: true }, preferences: { currency: "USD", locale: null },
  capabilities: ["RESERVE", "OWN_RESERVATIONS", "EDIT_PROFILE", "EDIT_PREFERENCES"], ...over,
});

function setup(load: (call: number) => Promise<unknown>) {
  let snap: AuthSnapshot = { status: "loading", user: null };
  const listeners = new Set<() => void>();
  const auth = {
    subscribe: (l: () => void) => { listeners.add(l); return () => listeners.delete(l); },
    getSnapshot: () => snap,
  };
  const emit = (next: AuthSnapshot) => { snap = next; listeners.forEach((l) => l()); };
  let clock = 1_000;
  let calls = 0;
  const loader = vi.fn(() => load(++calls));
  const store = createAppContextStore(auth, loader, () => clock);
  const seen: string[] = [];
  store.subscribe(() => seen.push(store.getSnapshot().status));
  return { store, emit, loader, seen, advance: (ms: number) => { clock += ms; } };
}
const signedIn = (id: string): AuthSnapshot => ({ status: "signed_in", user: { id } });
const flush = () => new Promise((r) => setTimeout(r, 0));
const problem = (status: number, code = "x") => Object.assign(new Error(code), { problem: { status, code } });

describe("application context lifecycle", () => {
  it("starts loading, becomes guest without any request when nobody is signed in", async () => {
    const t = setup(async () => body("u1"));
    expect(t.store.getSnapshot()).toEqual({ status: "loading" });
    t.emit({ status: "signed_out", user: null });
    expect(t.store.getSnapshot()).toEqual({ status: "guest" });
    expect(t.loader).not.toHaveBeenCalled();
  });

  it("loads the backend's context once after sign-in and keeps it ready", async () => {
    const t = setup(async () => body("u1"));
    t.emit(signedIn("u1"));
    expect(t.store.getSnapshot()).toEqual({ status: "loading" });   // nothing protected before the answer
    await flush();
    const s = t.store.getSnapshot();
    expect(s.status).toBe("ready");
    expect(s.status === "ready" && s.me.preferences.currency).toBe("USD");
    expect(t.loader).toHaveBeenCalledTimes(1);
  });

  it("does not ask again for a token refresh of the same user, until the answer is old", async () => {
    const t = setup(async () => body("u1"));
    t.emit(signedIn("u1")); await flush();
    t.emit(signedIn("u1")); t.emit(signedIn("u1")); await flush();
    expect(t.loader).toHaveBeenCalledTimes(1);
    t.advance(MAX_AGE_MS + 1);
    t.emit(signedIn("u1")); await flush();
    expect(t.loader).toHaveBeenCalledTimes(2);
  });

  it("shares one request between simultaneous triggers", async () => {
    let release!: (v: unknown) => void;
    const t = setup(() => new Promise((r) => { release = r; }));
    t.emit(signedIn("u1"));
    t.emit(signedIn("u1"));
    void t.store.refresh(); void t.store.refresh();
    expect(t.loader).toHaveBeenCalledTimes(1);
    release(body("u1")); await flush();
    expect(t.store.getSnapshot().status).toBe("ready");
  });

  it("drops the context at sign-out and never shows one user's answer for another", async () => {
    let release!: (v: unknown) => void;
    const t = setup((n) => (n === 1 ? new Promise((r) => { release = r; }) : Promise.resolve(body("u2", { preferences: { currency: "HTG", locale: null } }))));
    t.emit(signedIn("u1"));          // request 1 (slow)
    t.emit(signedIn("u2"));          // another user signs in before it answers
    await flush();
    release(body("u1")); await flush();   // u1's late answer must be ignored
    const s = t.store.getSnapshot();
    expect(s.status === "ready" && s.me.userId).toBe("u2");
    t.emit({ status: "signed_out", user: null });
    expect(t.store.getSnapshot()).toEqual({ status: "guest" });
  });

  it("a body that is not for this user, or unreadable, grants nothing", async () => {
    const other = setup(async () => body("someone-else"));
    other.emit(signedIn("u1")); await flush();
    expect(other.store.getSnapshot()).toEqual({ status: "unavailable" });
    const junk = setup(async () => ({ staff: true }));
    junk.emit(signedIn("u1")); await flush();
    expect(junk.store.getSnapshot()).toEqual({ status: "unavailable" });
  });

  it("a suspended account is its own state and is offered nothing", async () => {
    const t = setup(async () => body("u1", { accountStatus: "SUSPENDED", staff: true, role: "OWNER", permissions: ["TEAM_MANAGE"], capabilities: ["ADMINISTRATION", "RESERVE"] }));
    t.emit(signedIn("u1")); await flush();
    const s = t.store.getSnapshot();
    expect(s.status).toBe("suspended");
    if (s.status === "suspended") expect(s.me).toMatchObject({ staff: false, role: null, permissions: [], capabilities: [] });
  });

  it("a rejected token is unauthorized, an API that is down is unavailable; neither grants access", async () => {
    const expired = setup(async () => { throw problem(401, "session_expired"); });
    expired.emit(signedIn("u1")); await flush();
    expect(expired.store.getSnapshot()).toEqual({ status: "unauthorized" });
    const down = setup(async () => { throw problem(503, "x"); });
    down.emit(signedIn("u1")); await flush();
    expect(down.store.getSnapshot()).toEqual({ status: "unavailable" });
  });

  it("a failed REFRESH keeps the existing answer, except a 401 which ends it; retry works", async () => {
    let mode: "ok" | "down" | "401" = "ok";
    const t = setup(async () => { if (mode === "down") throw problem(0, "network_error"); if (mode === "401") throw problem(401); return body("u1"); });
    t.emit(signedIn("u1")); await flush();
    mode = "down"; await t.store.refresh();
    expect(t.store.getSnapshot().status).toBe("ready");
    mode = "401"; await t.store.refresh();
    expect(t.store.getSnapshot().status).toBe("unauthorized");
    mode = "ok"; await t.store.refresh();
    expect(t.store.getSnapshot().status).toBe("ready");
  });

  it("applyPreferences shows the API's confirmed preferences without another request", async () => {
    const t = setup(async () => body("u1"));
    t.emit(signedIn("u1")); await flush();
    t.store.applyPreferences({ currency: "HTG", locale: "ht" });
    const s = t.store.getSnapshot();
    expect(s.status === "ready" && s.me.preferences).toEqual({ currency: "HTG", locale: "ht" });
    expect(t.loader).toHaveBeenCalledTimes(1);
  });

  it("the server render is always the loading state (nothing about a person is rendered on the server)", () => {
    expect(setup(async () => body("u1")).store.getServerSnapshot()).toEqual({ status: "loading" });
  });
});

describe("parseMe: application context fields", () => {
  const ok = body("u1");
  it("reads the profile, preferences, status and capabilities strictly", () => {
    expect(parseMe(ok)).toMatchObject({ accountStatus: "ACTIVE", profile: { displayName: "Marie Joseph", complete: true }, preferences: { currency: "USD", locale: null }, capabilities: ["RESERVE", "OWN_RESERVATIONS", "EDIT_PROFILE", "EDIT_PREFERENCES"] });
    expect(parseMe({ ...ok, accountStatus: "BANNED" })).toBeNull();
    expect(parseMe({ ...ok, preferences: { currency: "EUR", locale: null } })).toBeNull();
    expect(parseMe({ ...ok, preferences: { currency: "USD", locale: "en" } })?.preferences.locale).toBe("en");
    expect(parseMe({ ...ok, preferences: { currency: "USD", locale: "de" } })).toBeNull();
    expect(parseMe({ ...ok, capabilities: [1] })).toBeNull();
    expect(parseMe({ ...ok, profile: "x" })).toBeNull();
  });
  it("an older API without these fields still reads as an active account with no preferences and no capabilities (nothing is granted)", () => {
    const dropped = new Set(["accountStatus", "profile", "preferences", "capabilities"]);
    const older = Object.fromEntries(Object.entries(ok).filter(([k]) => !dropped.has(k)));
    expect(parseMe(older)).toMatchObject({ accountStatus: "ACTIVE", preferences: { currency: null, locale: null }, capabilities: [], profile: { displayName: null } });
  });
  it("only an https avatar is kept", () => {
    expect(parseMe({ ...ok, profile: { ...ok.profile, avatarUrl: "http://x.test/a.png" } })?.profile.avatarUrl).toBeNull();
    expect(parseMe({ ...ok, profile: { ...ok.profile, avatarUrl: "javascript:alert(1)" } })?.profile.avatarUrl).toBeNull();
    expect(parseMe({ ...ok, profile: { ...ok.profile, avatarUrl: "https://lh3.googleusercontent.com/a" } })?.profile.avatarUrl).toBe("https://lh3.googleusercontent.com/a");
  });
});
