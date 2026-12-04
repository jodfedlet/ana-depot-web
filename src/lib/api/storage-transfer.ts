import { holdUpdates } from "@/lib/pwa/busy";
import { ApiError } from "./http";

/**
 * The two transfers that go straight between the browser and object storage, with short-lived URLs the API issued after its own checks. No credential, token or
 * correlation header is sent to storage, and these URLs are temporary secrets: never stored, never logged, never put in an error.
 */
export interface UploadTarget { url: string; method: string; headers: Record<string, string>; expiresAt: string }
export interface DownloadLink { url: string; contentType: string; expiresAt: string }
export interface BinaryBody { bytes: ArrayBuffer; contentType: string }

/** Direct upload with real progress (XMLHttpRequest: fetch cannot report upload progress). */
export function putToStorage(target: UploadTarget, file: Blob, onProgress: (fraction: number) => void = () => undefined, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const release = holdUpdates("upload"); // an upload in progress is never interrupted by a silent update (lib/pwa/busy.ts)
    const xhr = new XMLHttpRequest();
    xhr.addEventListener("loadend", release);
    xhr.open(target.method || "PUT", target.url);
    for (const [k, v] of Object.entries(target.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError({ status: xhr.status, code: "upload_put_failed" })));
    xhr.onerror = () => reject(new ApiError({ status: 0, code: "network_error" }));
    xhr.ontimeout = () => reject(new ApiError({ status: 0, code: "timeout" }));
    xhr.onabort = () => reject(new ApiError({ status: 0, code: "upload_aborted" }));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

/** A private file, read through its temporary link. Callers turn it into a short-lived object URL and never persist it. */
export async function readFromStorage(link: DownloadLink, signal?: AbortSignal): Promise<BinaryBody> {
  let response: Response;
  try {
    response = await fetch(link.url, { signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
  } catch {
    throw new ApiError({ status: 0, code: "network_error" });
  }
  if (!response.ok) throw new ApiError({ status: response.status, code: "storage_unavailable" });
  return { bytes: await response.arrayBuffer(), contentType: link.contentType };
}
