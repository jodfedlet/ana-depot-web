// @vitest-environment jsdom
import * as Sentry from "@sentry/browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/http";
import { reportClientError, setErrorSink } from "./report";
import { startErrorReporting } from "./sentry";

vi.mock("@sentry/browser", () => ({ init: vi.fn(), captureEvent: vi.fn() }));

const build = { production: true, sentryDsn: "https://key@o1.ingest.sentry.io/1", environment: "production" as const, release: "abc123" };

afterEach(() => { setErrorSink(null); vi.clearAllMocks(); });

describe("error reports to Sentry", () => {
  it("send nothing without a DSN or from the dev server", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    startErrorReporting({ ...build, sentryDsn: "" });
    startErrorReporting({ ...build, production: false });
    reportClientError(new Error("x"), "/p");
    expect(spy).toHaveBeenCalledOnce();
    expect(Sentry.init).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("send the report and nothing the SDK would add by itself", async () => {
    startErrorReporting(build);
    reportClientError(new ApiError({ status: 500, code: "internal_error", detail: "Marie Joseph +50937000000", correlationId: "corr-123456" }), "/reservations/x?phone=37000000");
    await vi.waitFor(() => expect(Sentry.captureEvent).toHaveBeenCalledOnce());
    expect(vi.mocked(Sentry.init).mock.calls[0]?.[0]).toMatchObject({ dsn: build.sentryDsn, environment: "production", release: "abc123", defaultIntegrations: false });
    const event = vi.mocked(Sentry.captureEvent).mock.calls[0]?.[0];
    expect(event).toMatchObject({ exception: { values: [{ type: "ApiError", value: "internal_error" }] }, tags: { status: 500, correlationId: "corr-123456", path: "/reservations/x" } });
    expect(JSON.stringify(event)).not.toMatch(/Marie|37000000/);
  });

  it("cover what no error boundary sees", async () => {
    startErrorReporting(build);
    window.dispatchEvent(new ErrorEvent("error", { error: new TypeError("x is undefined") }));
    await vi.waitFor(() => expect(Sentry.captureEvent).toHaveBeenCalled());
    expect(vi.mocked(Sentry.captureEvent).mock.calls[0]?.[0]).toMatchObject({ exception: { values: [{ type: "TypeError", value: "x is undefined" }] } });
  });
});
