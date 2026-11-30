import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("@/lib/auth/supabase-browser", () => ({ getBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: session.token ? { access_token: session.token } : null } }) } }) }));

import { getManualPayment, submitManualReceipt, toManualPaymentView, type ManualPaymentDto } from "./manual-payments";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;
const call = () => { const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit & { headers: Record<string, string> }]; return { url: new URL(String(url)), init }; };

beforeEach(() => { process.env.NEXT_PUBLIC_API_BASE_URL = "http://api.test"; session.token = null; fetchMock = vi.fn(async () => json(200, { reference: "ANA-1", reservationStatus: "PENDING_REVIEW", payment: null })); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { vi.unstubAllGlobals(); delete process.env.NEXT_PUBLIC_API_BASE_URL; });

const payment = {
  id: "p1", method: "MONCASH", status: "AWAITING_PAYMENT", amount: "25000.00", currency: "HTG", recipientPhone: "+50937123456",
  canSubmitReceipt: true, resubmissionAllowed: true, reason: null, receiptsRemaining: 3, receipts: [], history: [], createdAt: "2026-11-29T00:00:00Z", updatedAt: "2026-11-29T00:00:00Z",
} satisfies ManualPaymentDto;

describe("manual payment client", () => {
  it("a guest reads status with the phone in the body and no token", async () => {
    await getManualPayment(" ana-1 ", { kind: "guest", phone: "37123456" });
    const c = call();
    expect(c.url.pathname).toBe("/api/v1/reservations/ANA-1/manual-payment/status");
    expect(c.init.method).toBe("POST");
    expect(c.init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(String(c.init.body))).toEqual({ phone: "37123456" });
  });

  it("uploads the receipt as multipart with an idempotency key and no JSON content type", async () => {
    session.token = "tok";
    fetchMock.mockResolvedValueOnce(json(201, { payment }));
    const file = new File([Uint8Array.from([1, 2, 3])], "receipt.png", { type: "image/png" });
    await submitManualReceipt("ANA-1", { kind: "owner" }, file, "key-1");
    const c = call();
    expect(c.url.pathname).toBe("/api/v1/reservations/ANA-1/manual-payment/receipt");
    expect(c.init.headers.Authorization).toBe("Bearer tok");
    expect(c.init.headers["Idempotency-Key"]).toBe("key-1");
    expect(c.init.headers["Content-Type"]).toBeUndefined();
    expect(c.init.body).toBeInstanceOf(FormData);
  });

  it("turns the server payment into a view and refuses an unreadable amount", () => {
    expect(toManualPaymentView(payment)?.recipientPhone).toBe("+509 3712 3456");
    expect(toManualPaymentView(payment)?.amount).toEqual({ amount: 2500000, currency: "HTG" });
    expect(toManualPaymentView(null)).toBeNull();
    expect(toManualPaymentView({ ...payment, amount: "nope" })).toBeNull();
    expect(toManualPaymentView({ ...payment, method: "CASH" as "MONCASH" })).toBeNull();
  });
});
