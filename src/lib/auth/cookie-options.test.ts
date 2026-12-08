import { afterEach, describe, expect, it, vi } from "vitest";
import { authCookieOptions } from "./cookie-options";

afterEach(() => vi.unstubAllGlobals());

describe("authCookieOptions (browser)", () => {
  it("is not Secure on a plain-http page (local verification)", () => {
    vi.stubGlobal("window", { location: { protocol: "http:" } });
    expect(authCookieOptions()).toEqual({ secure: false, sameSite: "lax", path: "/" });
  });
  it("is Secure on an HTTPS page", () => {
    vi.stubGlobal("window", { location: { protocol: "https:" } });
    expect(authCookieOptions()).toEqual({ secure: true, sameSite: "lax", path: "/" });
  });
});
