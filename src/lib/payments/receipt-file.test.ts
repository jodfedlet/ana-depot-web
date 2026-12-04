import { describe, expect, it } from "vitest";
import { MAX_RECEIPT_BYTES, classifyReceipt } from "./receipt-file";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
const pdf = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);

describe("receipt file checks", () => {
  it("accepts a PNG, JPEG or PDF whose bytes match the declared type", () => {
    expect(classifyReceipt(png, "image/png")).toMatchObject({ ok: true, contentType: "image/png", extension: "png" });
    expect(classifyReceipt(jpeg, "image/jpg")).toMatchObject({ ok: true, contentType: "image/jpeg", extension: "jpg" });
    expect(classifyReceipt(pdf, "application/pdf")).toMatchObject({ ok: true, extension: "pdf" });
  });

  it("refuses an empty file, a file over the limit, a wrong type and a renamed file", () => {
    expect(classifyReceipt(new Uint8Array(), "image/png").ok).toBe(false);
    expect(classifyReceipt(undefined, "image/png")).toMatchObject({ code: "required" });
    expect(classifyReceipt(png, "image/png", png.length - 1)).toMatchObject({ code: "too_large" });
    expect(classifyReceipt(png, "image/gif")).toMatchObject({ code: "unsupported_type" });
    expect(classifyReceipt(png, "application/pdf")).toMatchObject({ code: "content_mismatch" });
    expect(MAX_RECEIPT_BYTES).toBe(5 * 1024 * 1024);
  });

  it("refuses WebP by its content, however it is declared", () => {
    const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0]);
    for (const declared of ["image/webp", "image/png", "image/jpeg", "application/pdf"]) expect(classifyReceipt(webp, declared), declared).toMatchObject({ ok: false, code: "unsupported_type" });
  });
});
