import { afterEach, describe, expect, it, vi } from "vitest";
import { browserApiBaseUrl, serverApiBaseUrl } from "./base-url";

afterEach(() => vi.unstubAllEnvs());

describe("API base URL resolution (mocked env)", () => {
  it("uses the runtime API address on the server and always routes browser calls through the same-origin proxy", () => {
    vi.stubEnv("API_BASE_URL", "http://internal:8080");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.com");
    expect(serverApiBaseUrl()).toBe("http://internal:8080");
    expect(browserApiBaseUrl()).toBe("same-origin");
    vi.stubEnv("API_BASE_URL", "");
    expect(serverApiBaseUrl()).toBeUndefined();
    expect(browserApiBaseUrl()).toBe("same-origin");
  });
});
