import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReceiptPreview, previewContent, type ReceiptPreviewState } from "./receipt-preview";

const bytes = (...b: number[]) => Uint8Array.from(b).buffer;
const pdf = { bytes: bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31), contentType: "application/pdf" };
const png = { bytes: bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), contentType: "image/png" };
const webp = { bytes: bytes(0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50), contentType: "image/webp" };
const html = new TextEncoder().encode("<html><script>alert(1)</script>").buffer;

let created: string[];
let revoked: string[];
beforeEach(() => {
  created = [];
  revoked = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => { const url = `blob:test/${created.length}`; created.push(url); return url; });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void revoked.push(url));
});
afterEach(() => vi.restoreAllMocks());

const watch = () => { const states: ReceiptPreviewState[] = []; return { states, controller: createReceiptPreview((s) => void states.push(s)), last: () => states[states.length - 1] }; };

describe("receipt preview", () => {
  it("shows a PDF or image only when the bytes are what the stored type says", () => {
    expect(previewContent(pdf)).toMatchObject({ kind: "pdf" });
    expect(previewContent(pdf)?.blob.type).toBe("application/pdf");
    expect(previewContent(png)).toMatchObject({ kind: "image" });
    expect(previewContent(webp)).toMatchObject({ kind: "image" }); // stored before WebP was refused
    for (const bad of [{ bytes: html, contentType: "application/pdf" }, { bytes: html, contentType: "text/html" }, { ...png, contentType: "application/pdf" }, { bytes: bytes(), contentType: "application/pdf" }]) expect(previewContent(bad)).toBeNull();
  });

  it("creates a URL only from a successful download, and revokes it when replaced and when closed", async () => {
    const w = watch();
    await w.controller.open(async () => pdf);
    expect(w.last()).toEqual({ preview: { url: "blob:test/0", kind: "pdf" }, loading: false, failed: false });
    await w.controller.open(async () => png);
    expect(revoked).toEqual(["blob:test/0"]);
    w.controller.close();
    expect(revoked).toEqual(["blob:test/0", "blob:test/1"]);
    await w.controller.open(async () => pdf);
    expect(created).toHaveLength(2); // nothing after closing
  });

  it("a refused download or an unexpected file creates no URL and drops the previous one", async () => {
    const w = watch();
    await w.controller.open(async () => pdf);
    await w.controller.open(async () => { throw new Error("404"); });
    expect(w.last()).toEqual({ preview: null, loading: false, failed: true });
    await w.controller.open(async () => ({ bytes: html, contentType: "application/pdf" }));
    expect(created).toHaveLength(1);
    expect(revoked).toEqual(["blob:test/0"]);
  });

  it("a download that finishes after the screen is gone creates nothing", async () => {
    const w = watch();
    let finish: (v: typeof pdf) => void = () => undefined;
    let aborted: AbortSignal | undefined;
    const pending = w.controller.open((signal) => { aborted = signal; return new Promise((r) => { finish = r; }); });
    w.controller.close();
    finish(pdf);
    await pending;
    expect(aborted?.aborted).toBe(true);
    expect(created).toEqual([]);
  });
});
