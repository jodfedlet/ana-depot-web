import { ApiError } from "../http";
import { attemptKey, endAttempt } from "../idempotency";
import { putToStorage } from "../storage-transfer";
import { completeImageUpload, requestImageUpload } from "./endpoints";
import type { AdminImage, UploadTicket } from "./dto";

/**
 * Product image upload, exactly as the API defines it: (1) ask the API for an upload ticket (it checks staff authorization, type and size and returns a
 * presigned URL for a server-chosen temporary object in private storage); (2) the BROWSER sends the file bytes straight there with the ticket's headers — no
 * credentials are ever in the browser, and the key is never chosen here; (3) tell the API it is done, so it checks what arrived, publishes a re-encoded copy and
 * only then attaches it to the product. A ticket without `upload` repeats one that is already completed: nothing is sent again.
 */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png"] as const; // what the API can verify and re-encode (WebP cannot be decoded reliably)

export type PutFn = (ticket: UploadTicket, file: Blob, onProgress: (fraction: number) => void, signal?: AbortSignal) => Promise<void>;

export const putWithXhr: PutFn = async (ticket, file, onProgress, signal) => {
  if (ticket.upload) await putToStorage(ticket.upload, file, onProgress, signal);
};

export async function uploadProductImage(productId: string, file: File, onProgress: (fraction: number) => void = () => undefined, put: PutFn = putWithXhr, signal?: AbortSignal): Promise<AdminImage> {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) throw new ApiError({ status: 422, code: "upload_type_not_allowed" });
  if (file.size <= 0) throw new ApiError({ status: 422, code: "upload_missing" });
  const scope = `image:${productId}`;
  // the same file, retried after an uncertain outcome, reuses the same ticket request (idempotent on the server); a different file is a new request
  const key = attemptKey(scope, { name: file.name, size: file.size, type: file.type, modified: file.lastModified });
  try {
    const ticket = await requestImageUpload(productId, file.type, file.size, { idempotencyKey: key, signal });
    if (ticket.upload) await put(ticket, file, onProgress, signal);
    onProgress(1);
    const image = await completeImageUpload(productId, ticket.uploadId, { signal });
    endAttempt(scope);
    return image;
  } catch (e) {
    const p = (e as ApiError).problem;
    if (p && p.code !== "timeout" && p.code !== "network_error" && (p.status ?? 0) < 500) endAttempt(scope); // a definite refusal ends the attempt
    throw e;
  }
}
