import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { completeAuthCallback, resetAuthCallbackForTests } from "./callback";

const ORIGIN = "https://shop.example";
const client = (result: { error: unknown } | Error) => {
  const answer = () => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result));
  return { auth: { exchangeCodeForSession: vi.fn(answer), verifyOtp: vi.fn(answer) } };
};
const run = (qs: string, c: ReturnType<typeof client> | null) => completeAuthCallback(new URLSearchParams(qs), ORIGIN, c as unknown as SupabaseClient);

beforeEach(() => resetAuthCallbackForTests());

describe("auth callback (browser exchange of the e-mailed / OAuth one-time code)", () => {
  it("exchanges the PKCE code and continues to the safe next path", async () => {
    const c = client({ error: null });
    expect(await run("code=abc&next=%2Fadmin", c)).toBe("/admin");
    expect(c.auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
  });
  it("defaults to the account page and never follows an external next", async () => {
    expect(await run("code=a", client({ error: null }))).toBe("/account");
    expect(await run("code=b&next=https%3A%2F%2Fevil.example", client({ error: null }))).toBe("/account");
    expect(await run("code=c&next=%2F%2Fevil.example", client({ error: null }))).toBe("/account");
  });
  it("verifies an e-mailed token_hash", async () => {
    const c = client({ error: null });
    expect(await run("token_hash=t&type=signup", c)).toBe("/account");
    expect(c.auth.verifyOtp).toHaveBeenCalledWith({ type: "signup", token_hash: "t" });
  });
  it.each([
    ["an OAuth cancellation", "error=access_denied", client({ error: null }), "/auth/error?reason=oauth"],
    ["a rejected OAuth code", "code=x", client({ error: new Error("bad") }), "/auth/error?reason=oauth"],
    ["a failed recovery link", "token_hash=t&type=recovery&next=%2Fauth%2Fupdate-password", client({ error: new Error("expired") }), "/auth/error?reason=reset"],
    ["a failed verification", "token_hash=t&type=signup", client(new Error("network")), "/auth/error?reason=verify"],
    ["missing parameters", "", client({ error: null }), "/auth/error?reason=verify"],
    ["no Supabase configuration", "code=x", null, "/auth/error?reason=oauth"],
  ])("ends on the error page after %s (never a success Supabase did not confirm)", async (_name, qs, c, expected) => {
    expect(await run(qs, c)).toBe(expected);
  });
  it("exchanges one code only ONCE, even if the page runs the effect twice (StrictMode, remount)", async () => {
    const c = client({ error: null });
    const [a, b] = await Promise.all([run("code=once", c), run("code=once", c)]);
    expect([a, b]).toEqual(["/account", "/account"]);
    expect(c.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });
});
