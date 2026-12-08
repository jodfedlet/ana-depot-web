import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createAuthStore } from "./auth-store";

/** A minimal stand-in for the Supabase client: one signed-in user, an auth-event emitter, a successful local sign-out. */
function fakeClient() {
  let emit: (event: string, session: unknown) => void = () => undefined;
  const user = { id: "u1", email: "e2e@ana-depot.test", app_metadata: {}, user_metadata: {} };
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user } } }),
      getUser: async () => ({ data: { user }, error: null }),
      onAuthStateChange: (cb: typeof emit) => { emit = cb; return { data: { subscription: { unsubscribe: () => undefined } } }; },
      signOut: async () => ({ error: null }),
    },
  } as unknown as SupabaseClient;
  return { client, signInAgain: () => emit("SIGNED_IN", { user }), lose: () => emit("SIGNED_OUT", null) };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe("auth store: own sign-out vs a lost session", () => {
  it("marks this tab's sign-out, and clears the mark once someone signs in again (regression: SPA kept it forever)", async () => {
    const fake = fakeClient();
    const store = createAuthStore(() => fake.client);
    store.subscribe(() => undefined);
    await settle();
    expect(store.getSnapshot().status).toBe("signed_in");

    expect(await store.signOut()).toBe(true);
    expect(store.getSnapshot().status).toBe("signed_out");
    expect(store.isSigningOut()).toBe(true); // the gates leave the navigation to the sign-out button

    fake.signInAgain();
    expect(store.getSnapshot().status).toBe("signed_in");
    expect(store.isSigningOut()).toBe(false);

    fake.lose(); // e.g. the session ended in another tab: this IS a lost session the gates must handle
    expect(store.getSnapshot().status).toBe("signed_out");
    expect(store.isSigningOut()).toBe(false);
  });
});
