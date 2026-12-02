import { afterEach, describe, expect, it, vi } from "vitest";
import { browserApiBaseUrl } from "./base-url";
import { parseApiOrigin } from "./origin";

afterEach(() => vi.unstubAllEnvs());

describe("API base URL resolution (mocked env)", () => {
  it("uses only the public build-time API origin in local development and browser builds", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://127.0.0.1:8080");
    expect(browserApiBaseUrl()).toBe("http://127.0.0.1:8080");
    vi.stubEnv("API_BASE_URL", "https://unused-runtime.example");
    expect(browserApiBaseUrl()).toBe("http://127.0.0.1:8080");
  });

  it("rejects missing, invalid, or path-based browser API configuration", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    expect(browserApiBaseUrl()).toBeUndefined();
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "not a URL");
    expect(browserApiBaseUrl()).toBeUndefined();
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.com/api/v1");
    expect(browserApiBaseUrl()).toBeUndefined();
  });

  it("accepts only an HTTP(S) origin with no credentials, path, query, or fragment", () => {
    expect(parseApiOrigin("https://ana-depot-api-671ab563217a.herokuapp.com")).toBe("https://ana-depot-api-671ab563217a.herokuapp.com");
    for (const value of ["ftp://api.example.com", "https://user:pass@api.example.com", "https://api.example.com/api/v1", "https://api.example.com?x=1", "https://api.example.com#x"]) {
      expect(parseApiOrigin(value)).toBeUndefined();
    }
  });
});
