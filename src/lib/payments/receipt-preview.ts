import type { BinaryBody } from "../api/storage-transfer";
import { detectFileType } from "./receipt-file";

/**
 * Showing a receipt. The only source of a preview's object URL is an authorized download (the caller passes the download itself), the bytes must really be a file
 * type we show, and the URL is revoked as soon as it is replaced or the screen goes away. Only a verified PDF ever reaches a frame (CSP `frame-src blob:`).
 */
export type ReceiptPreview = { url: string; kind: "image" | "pdf" };
export interface ReceiptPreviewState { preview: ReceiptPreview | null; loading: boolean; failed: boolean }
export const IDLE_PREVIEW: ReceiptPreviewState = { preview: null, loading: false, failed: false };

/** What to show for a downloaded receipt, or null when the bytes are not what the stored type says. WebP: receipts stored before it was refused. */
export function previewContent(body: BinaryBody): { blob: Blob; kind: ReceiptPreview["kind"] } | null {
  const type = body.contentType.split(";")[0].trim().toLowerCase();
  const detected = detectFileType(new Uint8Array(body.bytes));
  if (!detected || detected !== type) return null;
  return { blob: new Blob([body.bytes], { type: detected }), kind: detected === "application/pdf" ? "pdf" : "image" };
}

export function createReceiptPreview(onChange: (state: ReceiptPreviewState) => void) {
  let current: ReceiptPreview | null = null;
  let request: AbortController | null = null;
  let closed = false;
  const release = () => {
    if (current) URL.revokeObjectURL(current.url);
    current = null;
  };
  return {
    async open(download: (signal: AbortSignal) => Promise<BinaryBody>): Promise<void> {
      if (closed) return;
      request?.abort();
      const mine = (request = new AbortController());
      onChange({ preview: current, loading: true, failed: false });
      try {
        const content = previewContent(await download(mine.signal));
        if (mine.signal.aborted) return; // replaced or closed while downloading: nothing is created
        if (!content) throw new Error("not a receipt");
        release();
        current = { url: URL.createObjectURL(content.blob), kind: content.kind };
        onChange({ preview: current, loading: false, failed: false });
      } catch {
        if (mine.signal.aborted) return;
        release();
        onChange({ preview: null, loading: false, failed: true });
      }
    },
    close(): void {
      closed = true;
      request?.abort();
      release();
    },
  };
}
