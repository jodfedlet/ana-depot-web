import { afterEach, describe, expect, it, vi } from "vitest";
import { apiErrorKey, isForbidden, isSessionProblem, isUncertainOutcome, problemOf } from "./errors";
import { ApiError, SLOW_REQUEST_MS, createApiClient } from "./http";
import { type LogRecord, configureLogging } from "@/lib/observability/logger";

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": status >= 400 ? "application/problem+json" : "application/json", ...headers } });
const fail = async (call: Promise<unknown>): Promise<ApiError> => { try { await call; } catch (e) { return e as ApiError; } throw new Error("expected failure"); };

let records: LogRecord[] = [];
let restore: () => void = () => {};
const logs = () => { records = []; restore = configureLogging({ debug: true, sink: (r) => records.push(r) }); };
afterEach(() => { restore(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const client = (fetchImpl: () => Promise<Response>, extra: Record<string, unknown> = {}) =>
  createApiClient({ baseUrl: "http://api", getAccessToken: async () => "super-secret-token", fetchImpl: fetchImpl as unknown as typeof fetch, newId: () => "corr-fixed-0001", sleep: async () => {}, random: () => 0.5, ...extra });
const events = () => records.map((r) => r.event);

describe("API client logging", () => {
  it("logs the browser request lifecycle with method, route, status, duration and the correlation id", async () => {
    logs();
    await client(async () => json(200, [], { "x-correlation-id": "srv-echo-0001" })).get("/api/v1/admin/reservations", { q: "marie 509370", page: 0 });
    expect(events()).toEqual(["api.request.start", "api.request.ok"]);
    expect(records[0]).toMatchObject({ level: "debug", scope: "api", fields: { method: "GET", path: "/api/v1/admin/reservations", op: "admin.reservations", cid: "corr-fixed-0001", attempt: 1, queryKeys: ["q", "page"] } });
    expect(records[1].fields).toMatchObject({ status: 200, cid: "srv-echo-0001" });
    expect(typeof records[1].fields.durationMs).toBe("number");
  });
  it("never logs the token, the query VALUES, request bodies or identifiers", async () => {
    logs();
    const api = client(async () => json(200, {}));
    await api.get("/api/v1/admin/reservations/ANA-7K2P9Q", { q: "Marie Joseph 50937001234" });
    await api.post("/api/v1/reservations/lookup", { reference: "ANA-7K2P9Q", phone: "50937001234" });
    const text = JSON.stringify(records);
    expect(text).not.toMatch(/super-secret-token|Bearer|Marie|Joseph|50937001234|ANA-7K2P9Q/);
    expect(text).toContain("/api/v1/admin/reservations/:id");
  });
  it("keeps successful production browser requests quiet but logs failures", async () => {
    records = [];
    restore = configureLogging({ debug: false, sink: (r) => records.push(r) });
    await client(async () => json(200, [])).get("/x");
    expect(records).toHaveLength(0);
    await fail(client(async () => json(500, { code: "internal_error" })).get("/x", undefined, undefined));
    expect(records.map((r) => r.event)).toContain("api.request.server_error");
  });
  it("classifies failures: network, timeout, authentication, authorization, server, unexpected format", async () => {
    logs();
    const kinds: [string, () => Promise<Response>, string, string][] = [
      ["network", async () => { throw new TypeError("fetch failed"); }, "api.request.network_error", "warn"],
      ["timeout", async () => { throw new DOMException("t", "TimeoutError"); }, "api.request.timeout", "warn"],
      ["401", async () => json(401, { code: "unauthenticated" }), "api.auth.unauthenticated", "warn"],
      ["403", async () => json(403, { code: "forbidden" }), "api.auth.forbidden", "warn"],
      ["500", async () => json(500, { code: "internal_error", correlationId: "x" }, { "x-correlation-id": "srv-500-0001" }), "api.request.server_error", "error"],
      ["format", async () => new Response("<html>oops</html>", { status: 200, headers: { "content-type": "text/html" } }), "api.response.unexpected_format", "error"],
    ];
    for (const [, f, event, level] of kinds) {
      records.length = 0;
      await fail(client(f, { retries: 0 }).get("/api/v1/admin/reports/overview"));
      const last = records.at(-1)!;
      expect(last.event).toBe(event);
      expect(last.level).toBe(level);
      expect(last.fields).toMatchObject({ method: "GET", path: "/api/v1/admin/reports/overview" });
    }
    expect(records.at(-1)!.fields).toMatchObject({ status: 200, code: "invalid_response", contentType: "text/html" });
  });
  it("puts the call's diagnostics on the error (method, route, duration, attempts) and keeps the server's correlation id", async () => {
    logs();
    const e = await fail(client(async () => json(503, { code: "storage_unavailable" }, { "x-correlation-id": "srv-503-0001" }), { retries: 2 }).get("/api/v1/admin/products/3f2a6c1e-9d3b-4a55-8c1f-0a1b2c3d4e5f"));
    expect(e.problem).toMatchObject({ status: 503, code: "storage_unavailable", correlationId: "srv-503-0001", method: "GET", path: "/api/v1/admin/products/:id", attempts: 3 });
    expect(typeof e.problem.durationMs).toBe("number");
  });
  it("warns about a slow call that succeeded", async () => {
    logs();
    let t = 0;
    vi.stubGlobal("performance", { now: () => (t += SLOW_REQUEST_MS + 1) });
    await client(async () => json(200, {})).get("/x");
    expect(events()).toContain("api.request.slow");
    expect(records.find((r) => r.event === "api.request.slow")!.level).toBe("warn");
  });
  it("labels browser requests in development with ?_op=… and leaves production URLs untouched", async () => {
    const urls: string[] = [];
    const f = async (u: URL | string) => { urls.push(String(u)); return json(200, {}); };
    vi.stubGlobal("window", {});
    vi.stubEnv("MODE", "development");
    await client(f as never).get("/api/v1/admin/reports/overview");
    await client(f as never).get("/api/v1/admin/reservations", { page: 0, size: 20 });
    vi.stubEnv("MODE", "production");
    await client(f as never).get("/api/v1/admin/reservations", { page: 0, size: 20 });
    expect(urls).toEqual([
      "http://api/api/v1/admin/reports/overview?_op=admin.reports.overview",
      "http://api/api/v1/admin/reservations?_op=admin.reservations&page=0&size=20",
      "http://api/api/v1/admin/reservations?page=0&size=20",
    ]);
  });

  // Regression (acceptance review 2026-12-08, e2e:real): TanStack Query cancels a query when its page unmounts. When the headers had already arrived, the cut-off BODY read was
  // reported as "api.response.unexpected_format" at error level, i.e. a contract problem that did not exist.
  describe("a body read that does not complete is not a format error", () => {
    const failingBody = (error: unknown) => new Response(new ReadableStream({ start(c) { c.error(error); } }), { status: 200, headers: { "content-type": "application/json" } });
    it("caller cancelled while the body was arriving: silent, code timeout, never retried", async () => {
      logs();
      const ctl = new AbortController();
      let calls = 0;
      const e = await fail(client(async () => { calls++; ctl.abort(); return failingBody(new DOMException("aborted", "AbortError")); }).get("/api/v1/me/reservations", undefined, { signal: ctl.signal }));
      expect(e.problem.code).toBe("timeout");
      expect(calls).toBe(1);
      expect(records.filter((r) => r.level === "error" || r.level === "warn")).toEqual([]);
    });
    it("connection dropped mid-body: a transient network error (warn), not unexpected_format", async () => {
      logs();
      const e = await fail(client(async () => failingBody(new TypeError("network error")), { retries: 0 }).get("/api/v1/me/reservations"));
      expect(e.problem.code).toBe("network_error");
      expect(events()).not.toContain("api.response.unexpected_format");
      expect(records.find((r) => r.event === "api.request.network_error")?.level).toBe("warn");
    });
    it("a complete body that is not JSON is still reported as unexpected_format", async () => {
      logs();
      const e = await fail(client(async () => new Response("<html>", { status: 200 })).get("/x"));
      expect(e.problem.code).toBe("invalid_response");
      expect(records.find((r) => r.event === "api.response.unexpected_format")?.level).toBe("error");
    });
  });

});

describe("correlation id propagation", () => {
  it("sends X-Correlation-Id, keeps it across the retries of ONE call, and uses a new one for the next call", async () => {
    logs();
    const seen: string[] = [];
    let n = 0;
    const ids = ["corr-call-0001", "corr-call-0002"];
    const api = createApiClient({
      baseUrl: "http://api", sleep: async () => {}, random: () => 0, newId: () => ids[n++],
      fetchImpl: (async (_u: URL, init: RequestInit) => { seen.push((init.headers as Record<string, string>)["X-Correlation-Id"]); return seen.length < 3 ? json(503, {}) : json(200, {}); }) as unknown as typeof fetch,
    });
    await api.get("/x");
    await api.get("/y");
    expect(seen).toEqual(["corr-call-0001", "corr-call-0001", "corr-call-0001", "corr-call-0002"]);
    expect(records.filter((r) => r.event === "api.request.retry").map((r) => r.fields.cid)).toEqual(["corr-call-0001", "corr-call-0001"]);
  });
  it("an error carries the id the server echoed (the one in the API's own log line), else the one the client sent", async () => {
    const echoed = await fail(client(async () => json(500, { code: "internal_error" }, { "x-correlation-id": "from-server-01" }), { retries: 0 }).get("/x"));
    expect(echoed.problem.correlationId).toBe("from-server-01");
    const own = await fail(client(async () => { throw new TypeError("down"); }, { retries: 0 }).get("/x"));
    expect(own.problem.correlationId).toBe("corr-fixed-0001");
  });
});

describe("retry behaviour and error classes", () => {
  it("retries only idempotent GETs, at most `retries` times, and logs each retry", async () => {
    logs();
    const f = vi.fn(async () => json(503, {}));
    await fail(client(f).get("/x"));
    expect(f).toHaveBeenCalledTimes(3);
    expect(events().filter((e) => e === "api.request.retry")).toHaveLength(2);
  });
  it("never retries a write: a POST that fails is sent exactly once (no duplicate mutation)", async () => {
    for (const make of [async () => json(503, {}), async () => { throw new TypeError("down"); }, async () => { throw new DOMException("t", "TimeoutError"); }]) {
      const f = vi.fn(make);
      const e = await fail(client(f).post("/api/v1/admin/payments", { amount: "5.00" }, { idempotencyKey: "key-123456789" }));
      expect(f).toHaveBeenCalledOnce();
      expect(isUncertainOutcome(e)).toBe(true);   // the UI must retry with the SAME idempotency key
    }
  });
  it("does not retry a 4xx, an auth refusal, or a call the caller aborted", async () => {
    for (const status of [400, 401, 403, 404, 409, 422, 429]) {
      const f = vi.fn(async () => json(status, {}));
      await fail(client(f).get("/x"));
      expect(f).toHaveBeenCalledOnce();
    }
    const ac = new AbortController();
    const g = vi.fn(async () => { ac.abort(); throw new DOMException("a", "AbortError"); });
    await fail(client(g).get("/x", undefined, { signal: ac.signal }));
    expect(g).toHaveBeenCalledOnce();
  });
  it("a caller-aborted call is not reported as a network failure or timeout", async () => {
    logs();
    const ac = new AbortController();
    await fail(client(async () => { ac.abort(); throw new DOMException("a", "AbortError"); }).get("/x", undefined, { signal: ac.signal }));
    expect(events()).toEqual(["api.request.start"]);
  });
  it("distinguishes missing configuration, network, authentication, permission and server errors for the interface", async () => {
    const e = async (f: () => Promise<Response>) => fail(client(f, { retries: 0 }).get("/x"));
    const config = new ApiError({ status: 503, code: "api_not_configured" });
    const net = await e(async () => { throw new TypeError("down"); });
    const auth = await e(async () => json(401, { code: "unauthenticated" }));
    const perm = await e(async () => json(403, { code: "forbidden" }));
    const srv = await e(async () => json(500, { code: "internal_error" }));
    expect(apiErrorKey(config)).toBe("apiErrors.api_not_configured");
    expect(apiErrorKey(net)).toBe("apiErrors.network_error");
    expect(isSessionProblem(auth)).toBe(true);  expect(isForbidden(auth)).toBe(false);
    expect(isForbidden(perm)).toBe(true);       expect(isSessionProblem(perm)).toBe(false);
    expect(apiErrorKey(srv)).toBe("apiErrors.internal_error");
    expect(problemOf(srv)?.status).toBe(500);
    expect(new Set([apiErrorKey(net), apiErrorKey(auth), apiErrorKey(perm), apiErrorKey(srv)]).size).toBe(4);
  });
});
