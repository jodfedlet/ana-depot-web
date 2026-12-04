/** Largest receipt the API accepts by default (`ana.manual-payments.max-receipt-bytes`). */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

const ALLOWED = ["image/jpeg", "image/png", "application/pdf"] as const;
export type ReceiptContentType = (typeof ALLOWED)[number];

export type ReceiptCheck =
  | { ok: true; contentType: ReceiptContentType; extension: "jpg" | "png" | "pdf" }
  | { ok: false; code: "required" | "too_large" | "unsupported_type" | "content_mismatch" };

/** Classifies a receipt from its bytes. The declared type must match the file header (a renamed file is refused). */
export function classifyReceipt(bytes: Uint8Array | null | undefined, declared: string | null | undefined, maxBytes = MAX_RECEIPT_BYTES): ReceiptCheck {
  if (!bytes || bytes.length === 0) return { ok: false, code: "required" };
  if (bytes.length > maxBytes) return { ok: false, code: "too_large" };
  let claimed = (declared ?? "").trim().toLowerCase();
  if (claimed === "image/jpg") claimed = "image/jpeg";
  if (!(ALLOWED as readonly string[]).includes(claimed)) return { ok: false, code: "unsupported_type" };
  const detected = detectFileType(bytes);
  if (detected === "image/webp") return { ok: false, code: "unsupported_type" }; // the API refuses WebP by content, whatever it is named
  if (!detected || detected !== claimed) return { ok: false, code: "content_mismatch" };
  const extension = detected === "image/jpeg" ? "jpg" : detected === "image/png" ? "png" : "pdf";
  return { ok: true, contentType: detected, extension };
}

/** What the bytes are, from their signature. WebP is recognized so that it can be refused on upload and still shown for receipts stored earlier. */
export function detectFileType(b: Uint8Array): ReceiptContentType | "image/webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
  return null;
}
