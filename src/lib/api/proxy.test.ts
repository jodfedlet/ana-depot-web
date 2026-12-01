import { afterEach, describe, expect, it, vi } from "vitest";
import { configureLogging, type LogRecord } from "@/lib/observability/logger";
import { forwardApiRequest } from "./proxy";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("same-origin API proxy", () => {
  it("forwards the endpoint, method and correlation id without cookies or unrelated headers", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    let target: URL | undefined;
    let init: RequestInit | undefined;
    const fetchImpl = vi.fn(async (url: URL | RequestInfo, options?: RequestInit) => {
      target = url as URL;
      init = options;
      return Response.json([{ id: "p1" }], { headers: { "x-correlation-id": "api-corr-0001" } });
    });
    const request = new Request("https://shop.example/api/v1/products?page=2", {
      headers: {
        "X-Correlation-Id": "browser-corr-0001",
        Authorization: "Bearer do-not-log",
        Cookie: "session=do-not-forward",
        Origin: "https://shop.example",
        "X-Internal-Header": "do-not-forward",
      },
    });

    const response = await forwardApiRequest(request, fetchImpl as typeof fetch);

    expect(target?.href).toBe("https://api.dev.example/api/v1/products?page=2");
    expect(init?.method).toBe("GET");
    expect(new Headers(init?.headers).get("x-correlation-id")).toBe("browser-corr-0001");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer do-not-log");
    expect(new Headers(init?.headers).has("cookie")).toBe(false);
    expect(new Headers(init?.headers).has("x-internal-header")).toBe(false);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-correlation-id")).toBe("api-corr-0001");
    await expect(response.json()).resolves.toEqual([{ id: "p1" }]);
  });

  it("preserves upstream error status, safe response data and retry headers while logging only metadata", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    const records: LogRecord[] = [];
    const restore = configureLogging({ debug: true, sink: (record) => records.push(record) });
    try {
      const request = new Request("https://shop.example/api/v1/products?q=private-search", {
        headers: { "X-Correlation-Id": "browser-corr-0002", Origin: "https://shop.example" },
      });
      const response = await forwardApiRequest(request, async () => Response.json({
        status: 429,
        code: "rate_limited",
        detail: "Do not include response bodies in logs.",
      }, {
        status: 429,
        headers: { "Retry-After": "30", "X-Correlation-Id": "api-corr-0002", "Set-Cookie": "private=value" },
      }));

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("30");
      expect(response.headers.get("set-cookie")).toBeNull();
      await expect(response.json()).resolves.toMatchObject({ code: "rate_limited", detail: "Do not include response bodies in logs." });
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({
        level: "warn",
        event: "api.server.proxy.response_error",
        fields: {
          method: "GET",
          path: "/api/v1/products",
          upstreamUrl: "https://api.dev.example/api/v1/products",
          status: 429,
          code: "rate_limited",
          cid: "api-corr-0002",
        },
      });
      expect(JSON.stringify(records)).not.toMatch(/private-search|response bodies|private=value|Bearer|Cookie/);
    } finally {
      restore();
    }
  });

  it("returns an explicit missing-configuration response and diagnostic log without calling upstream", async () => {
    vi.stubEnv("API_BASE_URL", "");
    const records: LogRecord[] = [];
    const restore = configureLogging({ debug: true, sink: (record) => records.push(record) });
    try {
      const fetchImpl = vi.fn();
      const response = await forwardApiRequest(
        new Request("https://shop.example/api/v1/products", { headers: { "X-Correlation-Id": "browser-corr-0003" } }),
        fetchImpl as typeof fetch,
      );

      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({ code: "api_not_configured", correlationId: "browser-corr-0003" });
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(records[0]).toMatchObject({ event: "api.proxy.configuration_missing", fields: { code: "api_not_configured", cid: "browser-corr-0003" } });
    } finally {
      restore();
    }
  });

  it("does not expose upstream failure details and produces a traceable gateway response", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    const records: LogRecord[] = [];
    const restore = configureLogging({ debug: true, sink: (record) => records.push(record) });
    try {
      const response = await forwardApiRequest(
        new Request("https://shop.example/api/v1/products", { headers: { "X-Correlation-Id": "browser-corr-0004" } }),
        async () => { throw new TypeError("private host and stack details"); },
      );

      expect(response.status).toBe(502);
      const body = await response.json();
      expect(body).toMatchObject({ status: 502, code: "network_error", correlationId: "browser-corr-0004" });
      expect(JSON.stringify(body)).not.toMatch(/private host|stack details|api\.dev\.example/);
      expect(records[0]).toMatchObject({ event: "api.server.proxy.upstream_unreachable", fields: { code: "network_error", cid: "browser-corr-0004", status: 502 } });
    } finally {
      restore();
    }
  });

  it("rejects cross-origin calls rather than acting as an API proxy for another site", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    const fetchImpl = vi.fn();
    const response = await forwardApiRequest(
      new Request("https://shop.example/api/v1/products", { headers: { Origin: "https://attacker.example" } }),
      fetchImpl as typeof fetch,
    );

    expect(response.status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
