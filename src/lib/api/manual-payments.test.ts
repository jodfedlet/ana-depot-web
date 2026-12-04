import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("@/lib/auth/supabase-browser", () => ({ getBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: session.token ? { access_token: session.token } : null } }) } }) }));

import { getManualPayment, readOwnReceipt, submitManualReceipt, toManualPaymentView, type ManualPaymentDto } from "./manual-payments";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;
const call = () => { const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit & { headers: Record<string, string> }]; return { url: new URL(String(url)), init }; };

beforeEach(() => { vi.stubGlobal("window", { location: { origin: "http://shop.test" } }); session.token = null; fetchMock = vi.fn(async () => json(200, { reference: "ANA-1", reservationStatus: "PENDING_REVIEW", payment: null })); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());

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

  const ticket = { uploadId: "u1", contentType: "image/png", sizeBytes: 3, upload: { url: "https://acct.r2.test/uploads/receipt-uploads/x.png?X-Amz-Signature=s", method: "PUT", headers: { "Content-Type": "image/png" }, expiresAt: "" } };
  const receipt = () => new File([Uint8Array.from([1, 2, 3])], "receipt.png", { type: "image/png" });
  const request = (i: number) => { const [url, init] = fetchMock.mock.calls[i] as unknown as [URL, RequestInit & { headers: Record<string, string> }]; return { url: new URL(String(url)), init }; };

  it("sends a receipt as ticket, direct upload, completion: the file never goes to the API", async () => {
    session.token = "tok";
    const order: string[] = [];
    fetchMock.mockImplementationOnce(async () => { order.push("ticket"); return json(201, ticket); }).mockImplementationOnce(async () => { order.push("complete"); return json(201, { reference: "ANA-1", reservationStatus: "PENDING_REVIEW", payment }); });
    const put = vi.fn(async () => { order.push("put"); });
    const file = receipt();
    await submitManualReceipt("ANA-1", { kind: "owner" }, file, "key-1", { put });
    expect(order).toEqual(["ticket", "put", "complete"]);
    expect(put.mock.calls[0]).toEqual([ticket.upload, file, undefined, undefined]);
    expect(request(0).url.pathname).toBe("/api/v1/reservations/ANA-1/manual-payment/receipt/uploads");
    expect(request(0).init.headers.Authorization).toBe("Bearer tok");
    expect(request(0).init.headers["Idempotency-Key"]).toBe("key-1");
    expect(JSON.parse(String(request(0).init.body))).toEqual({ contentType: "image/png", sizeBytes: 3 });
    expect(request(1).url.pathname).toBe("/api/v1/reservations/ANA-1/manual-payment/receipt/uploads/u1/complete");
  });

  it("a guest proves ownership on both API calls; a repeat of a completed upload sends nothing again", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { ...ticket, upload: null })).mockResolvedValueOnce(json(201, { reference: "ANA-1", reservationStatus: "PENDING_REVIEW", payment }));
    const put = vi.fn(async () => undefined);
    await submitManualReceipt("ANA-1", { kind: "guest", phone: "37123456" }, receipt(), "key-1", { put });
    expect(put).not.toHaveBeenCalled();
    expect(JSON.parse(String(request(0).init.body))).toMatchObject({ phone: "37123456" });
    expect(JSON.parse(String(request(1).init.body))).toEqual({ phone: "37123456" });
  });

  it("a failed direct upload never reports a receipt", async () => {
    fetchMock.mockResolvedValueOnce(json(201, ticket));
    await expect(submitManualReceipt("ANA-1", { kind: "guest", phone: "37123456" }, receipt(), "key-1", { put: async () => { throw new Error("refused"); } })).rejects.toThrow("refused");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads its own receipt through a short-lived link, sending storage no credential, token or API header", async () => {
    session.token = "tok";
    fetchMock.mockResolvedValueOnce(json(200, { url: "https://acct.r2.test/receipts/r.png?X-Amz-Signature=s", contentType: "image/png", expiresAt: "" })).mockResolvedValueOnce(new Response(Uint8Array.from([9, 8]), { status: 200 }));
    const body = await readOwnReceipt("ANA-1", { kind: "owner" }, "r1");
    expect(request(0).url.pathname).toBe("/api/v1/reservations/ANA-1/manual-payment/receipts/r1/download-url");
    expect(request(1).url.host).toBe("acct.r2.test");
    expect(request(1).init.headers).toBeUndefined();
    expect(request(1).init.credentials).toBe("omit");
    expect(new Uint8Array(body.bytes)).toEqual(Uint8Array.from([9, 8]));
    expect(body.contentType).toBe("image/png");
  });

  it("an expired or refused link is an error that does not carry the URL", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { url: "https://acct.r2.test/receipts/r.png?X-Amz-Signature=secret", contentType: "image/png", expiresAt: "" })).mockResolvedValueOnce(new Response("expired", { status: 403 }));
    const failure = await readOwnReceipt("ANA-1", { kind: "guest", phone: "37123456" }, "r1").catch((e: unknown) => e);
    expect(failure).toMatchObject({ problem: { status: 403 } });
    expect(JSON.stringify(failure) + String(failure)).not.toContain("secret");
  });

  it("turns the server payment into a view and refuses an unreadable amount", () => {
    expect(toManualPaymentView(payment)?.recipientPhone).toBe("+509 3712 3456");
    expect(toManualPaymentView(payment)?.amount).toEqual({ amount: 2500000, currency: "HTG" });
    expect(toManualPaymentView(null)).toBeNull();
    expect(toManualPaymentView({ ...payment, amount: "nope" })).toBeNull();
    expect(toManualPaymentView({ ...payment, method: "CASH" as "MONCASH" })).toBeNull();
  });
});
