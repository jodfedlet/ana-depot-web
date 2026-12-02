import { afterEach, describe, expect, it, vi } from "vitest";
import { configureLogging, type LogRecord } from "@/lib/observability/logger";
import { forwardApiRequest } from "./proxy";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("same-origin API proxy", () => {
  it("forwards the categories path exactly and accepts an empty JSON array", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example/");
    let target: URL | undefined;
    const response = await forwardApiRequest(
      new Request("https://shop.example/api/v1/categories", { headers: { "X-Correlation-Id": "browser-corr-cat1" } }),
      async (url) => {
        target = url as URL;
        return Response.json([], { headers: { "X-Correlation-Id": "api-corr-cat01" } });
      },
    );

    expect(target?.href).toBe("https://api.dev.example/api/v1/categories");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-correlation-id")).toBe("api-corr-cat01");
    await expect(response.json()).resolves.toEqual([]);
  });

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

  it("preserves upstream error status and safe fields, strips raw details, and logs only metadata", async () => {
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
        errors: [
          { field: "quantity", code: "min", message: "private submitted value" },
          { field: "unsafe;field", code: "invalid" },
        ],
      }, {
        status: 429,
        headers: { "Retry-After": "30", "X-Correlation-Id": "api-corr-0002", "Set-Cookie": "private=value" },
      }));

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("30");
      expect(response.headers.get("set-cookie")).toBeNull();
      await expect(response.json()).resolves.toEqual({
        status: 429,
        code: "rate_limited",
        errors: [{ field: "quantity", code: "min" }],
        correlationId: "api-corr-0002",
      });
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

  it("forwards an upstream 503 without leaking its exception body", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    const records: LogRecord[] = [];
    const restore = configureLogging({ debug: true, sink: (record) => records.push(record) });
    try {
      const response = await forwardApiRequest(
        new Request("https://shop.example/api/v1/categories", { headers: { "X-Correlation-Id": "browser-corr-5031" } }),
        async () => Response.json({
          status: 503,
          code: "service_unavailable",
          detail: "java.lang.Exception: password=private-secret",
          stackTrace: "private stack",
        }, { status: 503 }),
      );
      const body = await response.json();

      expect(response.status).toBe(503);
      expect(body).toEqual({ status: 503, code: "service_unavailable", correlationId: "browser-corr-5031" });
      expect(JSON.stringify(body)).not.toMatch(/private-secret|stack|java\.lang/);
      expect(records[0]).toMatchObject({
        event: "api.server.proxy.server_error",
        fields: {
          method: "GET",
          upstreamUrl: "https://api.dev.example/api/v1/categories",
          status: 503,
          code: "service_unavailable",
          cid: "browser-corr-5031",
          durationMs: expect.any(Number),
        },
      });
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
      expect(records[0]).toMatchObject({
        event: "api.proxy.configuration_missing",
        fields: {
          code: "api_not_configured", cause: "missing_base_url", cid: "browser-corr-0003",
          status: 503, durationMs: 0, upstreamUrl: null,
        },
      });
    } finally {
      restore();
    }
  });

  it("rejects an invalid API base URL without logging its value", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example/private/path");
    const records: LogRecord[] = [];
    const restore = configureLogging({ debug: true, sink: (record) => records.push(record) });
    const fetchImpl = vi.fn();
    try {
      const response = await forwardApiRequest(
        new Request("https://shop.example/api/v1/categories", { headers: { "X-Correlation-Id": "browser-corr-inv1" } }),
        fetchImpl as typeof fetch,
      );

      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({ status: 503, code: "api_not_configured" });
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(records[0]).toMatchObject({
        event: "api.proxy.configuration_invalid",
        fields: { cause: "invalid_base_url", status: 503, durationMs: 0, upstreamUrl: null },
      });
      expect(JSON.stringify(records)).not.toContain("private/path");
    } finally {
      restore();
    }
  });

  it.each([
    ["connection refused", "ECONNREFUSED"],
    ["DNS lookup failure", "ENOTFOUND"],
  ])("returns a traceable 502 for %s with a sanitized cause", async (_label, causeCode) => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    const records: LogRecord[] = [];
    const restore = configureLogging({ debug: true, sink: (record) => records.push(record) });
    try {
      const response = await forwardApiRequest(
        new Request("https://shop.example/api/v1/categories?secret=do-not-log", { headers: { "X-Correlation-Id": "browser-corr-0004" } }),
        async () => {
          const cause = Object.assign(new Error("private low-level details"), { code: causeCode });
          throw new TypeError("fetch failed", { cause });
        },
      );

      expect(response.status).toBe(502);
      const body = await response.json();
      expect(body).toMatchObject({ status: 502, code: "network_error", correlationId: "browser-corr-0004" });
      expect(JSON.stringify(body)).not.toMatch(/private|api\.dev\.example/);
      expect(records[0]).toMatchObject({
        event: "api.server.proxy.upstream_unreachable",
        fields: {
          code: "network_error", cause: causeCode, cid: "browser-corr-0004", status: 502,
          upstreamUrl: "https://api.dev.example/api/v1/categories", durationMs: expect.any(Number),
        },
      });
      expect(JSON.stringify(records)).not.toMatch(/private low-level|do-not-log|fetch failed/);
    } finally {
      restore();
    }
  });

  it("returns a 504 on timeout and logs the distinct timeout cause", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    const records: LogRecord[] = [];
    const restore = configureLogging({ debug: true, sink: (record) => records.push(record) });
    try {
      const response = await forwardApiRequest(
        new Request("https://shop.example/api/v1/categories", { headers: { "X-Correlation-Id": "browser-corr-time1" } }),
        async (_url, init) => new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal as AbortSignal;
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        }),
        { timeoutMs: 1 },
      );

      expect(response.status).toBe(504);
      await expect(response.json()).resolves.toMatchObject({ status: 504, code: "timeout", correlationId: "browser-corr-time1" });
      expect(records[0]).toMatchObject({
        event: "api.server.proxy.upstream_unreachable",
        fields: { status: 504, code: "timeout", cause: "TimeoutError", cid: "browser-corr-time1" },
      });
    } finally {
      restore();
    }
  });

  it("passes successful non-JSON responses through for the API client to reject as invalid format", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    const response = await forwardApiRequest(
      new Request("https://shop.example/api/v1/categories"),
      async () => new Response("<html>not an API response</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html");
    await expect(response.text()).resolves.toContain("<html>");
  });

  it("preserves a bodyless upstream 304 response", async () => {
    vi.stubEnv("API_BASE_URL", "https://api.dev.example");
    const response = await forwardApiRequest(
      new Request("https://shop.example/api/v1/categories"),
      async () => new Response(null, { status: 304, headers: { "x-correlation-id": "api-corr-30401" } }),
    );

    expect(response.status).toBe(304);
    expect(response.headers.get("x-correlation-id")).toBe("api-corr-30401");
    await expect(response.text()).resolves.toBe("");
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
