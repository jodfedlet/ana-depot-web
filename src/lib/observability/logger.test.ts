import { afterEach, describe, expect, it, vi } from "vitest";
import { type LogRecord, configureLogging, logger, operationOf, routeOf } from "./logger";

const capture = (debug: boolean | null) => {
  const records: LogRecord[] = [];
  const restore = configureLogging({ debug, sink: (r) => records.push(r) });
  return { records, restore };
};
let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; vi.unstubAllEnvs(); });

describe("structured logger", () => {
  it("always logs warn/error, and logs debug/info only in debug mode", () => {
    const quiet = capture(false);
    restore = quiet.restore;
    logger.debug("api", "api.request.start");
    logger.info("api", "api.request.rejected");
    logger.warn("api", "api.request.timeout");
    logger.error("api", "api.request.server_error");
    expect(quiet.records.map((r) => r.event)).toEqual(["api.request.timeout", "api.request.server_error"]);
    quiet.restore();
    const loud = capture(true);
    restore = loud.restore;
    logger.debug("api", "api.request.start");
    expect(loud.records).toHaveLength(1);
  });
  it("is quiet by default in production and on in development; NEXT_PUBLIC_API_DEBUG switches production on", () => {
    const c = capture(null);
    restore = c.restore;
    vi.stubEnv("NODE_ENV", "production");
    logger.debug("api", "a");
    expect(c.records).toHaveLength(0);
    vi.stubEnv("NEXT_PUBLIC_API_DEBUG", "true");
    logger.debug("api", "b");
    expect(c.records.map((r) => r.event)).toEqual(["b"]);
    vi.unstubAllEnvs();
    vi.stubEnv("NODE_ENV", "development");
    logger.info("api", "c");
    expect(c.records.map((r) => r.event)).toEqual(["b", "c"]);
  });
  it("drops sensitive keys and bounds values: tokens, cookies, bodies, phone, e-mail, payment never reach a log line", () => {
    const c = capture(true);
    restore = c.restore;
    logger.warn("api", "x", { cid: "c1", status: 401, Authorization: "Bearer abc", accessToken: "t", cookie: "sb=1", password: "p", phone: "+509", email: "a@b.co", body: "{}", cardNumber: "4111", paymentRef: "p1", customerName: "Marie", note: "x".repeat(500), queryKeys: ["q", "page"] });
    const f = c.records[0].fields;
    expect(Object.keys(f).sort()).toEqual(["cid", "note", "queryKeys", "status"]);
    expect((f.note as string).length).toBe(200);
    expect(JSON.stringify(c.records[0])).not.toMatch(/Bearer|4111|Marie|a@b\.co|\+509/);
  });
  it("never throws, even when the sink does", () => {
    const restoreSink = configureLogging({ debug: true, sink: () => { throw new Error("sink down"); } });
    restore = restoreSink;
    expect(() => logger.error("api", "x")).not.toThrow();
  });
  it("writes ONE JSON line on the server console", () => {
    restore = configureLogging({ debug: true, sink: null });
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    logger.warn("api", "api.request.timeout", { method: "GET", path: "/api/v1/x", cid: "abc12345", durationMs: 10_001 });
    expect(spy).toHaveBeenCalledOnce();
    const line = JSON.parse(spy.mock.calls[0][0] as string);
    expect(line).toMatchObject({ level: "warn", scope: "api", event: "api.request.timeout", method: "GET", path: "/api/v1/x", cid: "abc12345", durationMs: 10001 });
    spy.mockRestore();
  });
});

describe("route labels", () => {
  it("replaces identifiers, drops the query string and gives a readable operation name", () => {
    expect(routeOf("/api/v1/admin/reservations/ANA-7K2P9Q?phone=50937000000")).toBe("/api/v1/admin/reservations/:id");
    expect(routeOf("/api/v1/admin/products/3f2a6c1e-9d3b-4a55-8c1f-0a1b2c3d4e5f/images")).toBe("/api/v1/admin/products/:id/images");
    expect(routeOf("/api/v1/admin/customers/50937001234")).toBe("/api/v1/admin/customers/:id");
    expect(operationOf("/api/v1/admin/reports/overview")).toBe("admin.reports.overview");
    expect(operationOf("/api/v1/admin/reservations")).toBe("admin.reservations");
    expect(operationOf("/api/v1/admin/reservations/ANA-7K2P9Q/accept")).toBe("admin.reservations._.accept");
  });
});
