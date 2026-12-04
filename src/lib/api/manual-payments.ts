import { anonymousApiClient } from "./client";
import { apiNotConfigured } from "./base-url";
import { decimalToMinor } from "./decimal";
import { newIdempotencyKey } from "./http";
import { signedInClient } from "./session-client";
import { putToStorage, readFromStorage, type DownloadLink, type UploadTarget } from "./storage-transfer";
import { normalizeReference } from "../reservations/access-store";
import type { PayerAccess } from "./online-payments";
import { formatHaitianPhone } from "../payments/haitian-phone";
import type { ManualMethod, ManualStatus } from "../payments/manual";
import type { Money } from "../money";

/**
 * The customer's MonCash / NatCash payment. Confirmation is not here: a receipt only asks the store to look.
 * Ownership is the reservation rule (reference + phone, or the signed-in owner). The storage path of a receipt is never returned.
 */
export interface ManualReceiptDto { id: string; sequence: number; contentType: string; sizeBytes: number; submittedAt: string; current: boolean }
export interface ManualHistoryDto { type: string; to: string; reason: string | null; at: string }
export interface ManualPaymentDto {
  id: string;
  method: ManualMethod;
  status: ManualStatus;
  amount: string;
  currency: string;
  recipientPhone: string;
  canSubmitReceipt: boolean;
  resubmissionAllowed: boolean;
  reason: string | null;
  receiptsRemaining: number;
  receipts: ManualReceiptDto[];
  history: ManualHistoryDto[];
  createdAt: string;
  updatedAt: string;
}
export interface ManualPaymentResponse { reference: string; reservationStatus: string | null; payment: ManualPaymentDto | null }

export interface ManualPaymentView {
  id: string;
  method: ManualMethod;
  status: ManualStatus;
  amount: Money;
  /** The number the customer was told to pay, formatted for display. It is the snapshot from when the reservation was created. */
  recipientPhone: string;
  canSubmitReceipt: boolean;
  resubmissionAllowed: boolean;
  reason: string | null;
  receiptsRemaining: number;
  receipts: ManualReceiptDto[];
  history: ManualHistoryDto[];
}

type Opts = { signal?: AbortSignal };

const clientFor = async (access: PayerAccess) => {
  if (access.kind === "owner") return signedInClient();
  const c = anonymousApiClient();
  if (!c) throw apiNotConfigured();
  return c;
};
const phoneBody = (access: PayerAccess) => (access.kind === "guest" ? { phone: access.phone } : {});
const base = (reference: string) => `/api/v1/reservations/${encodeURIComponent(normalizeReference(reference))}/manual-payment`;

export async function getManualPayment(reference: string, access: PayerAccess, o: Opts = {}): Promise<ManualPaymentResponse> {
  return (await clientFor(access)).post<ManualPaymentResponse>(`${base(reference)}/status`, phoneBody(access), { signal: o.signal });
}

/** `upload` is null when the request repeats one whose upload has already been completed. */
export interface ReceiptUploadTicket { uploadId: string; contentType: string; sizeBytes: number; upload: UploadTarget | null }

/**
 * Sends a receipt in three steps: the API authorizes one upload (idempotency key: a retry names the same upload), the browser sends the file straight to private
 * storage, and the API checks what arrived. Only the last answer means the store has the receipt.
 */
export async function submitManualReceipt(reference: string, access: PayerAccess, file: File, idempotencyKey: string, o: Opts & { put?: typeof putToStorage } = {}): Promise<ManualPaymentResponse> {
  const client = await clientFor(access);
  const ticket = await client.post<ReceiptUploadTicket>(`${base(reference)}/receipt/uploads`, { contentType: file.type, sizeBytes: file.size, ...phoneBody(access) }, { idempotencyKey, signal: o.signal });
  if (ticket.upload) await (o.put ?? putToStorage)(ticket.upload, file, undefined, o.signal);
  return client.post<ManualPaymentResponse>(`${base(reference)}/receipt/uploads/${encodeURIComponent(ticket.uploadId)}/complete`, phoneBody(access), { signal: o.signal });
}

/** The owner's own receipt, as bytes: the API checks ownership and answers with a short-lived link into private storage. */
export async function readOwnReceipt(reference: string, access: PayerAccess, receiptId: string, o: Opts = {}) {
  const link = await (await clientFor(access)).post<DownloadLink>(`${base(reference)}/receipts/${encodeURIComponent(receiptId)}/download-url`, phoneBody(access), { signal: o.signal });
  return readFromStorage(link, o.signal);
}

export { newIdempotencyKey };

const STATUSES = new Set<string>(["AWAITING_PAYMENT", "RECEIPT_SUBMITTED", "UNDER_REVIEW", "CONFIRMED", "REJECTED", "RESUBMISSION_REQUIRED", "CANCELLED"]);

/** The wire payment, or null when it cannot be shown truthfully (unknown method, unreadable amount). A missing payment is reservation-only. */
export function toManualPaymentView(dto: ManualPaymentDto | null | undefined): ManualPaymentView | null {
  if (!dto) return null;
  if (dto.method !== "MONCASH" && dto.method !== "NATCASH") return null;
  if (!STATUSES.has(dto.status)) return null;
  const minor = decimalToMinor(dto.amount, dto.currency);
  if (minor === null || !dto.recipientPhone) return null;
  return {
    id: dto.id,
    method: dto.method,
    status: dto.status,
    amount: { amount: minor, currency: dto.currency },
    recipientPhone: formatHaitianPhone(dto.recipientPhone),
    canSubmitReceipt: dto.canSubmitReceipt === true,
    resubmissionAllowed: dto.resubmissionAllowed === true,
    reason: dto.reason ?? null,
    receiptsRemaining: dto.receiptsRemaining ?? 0,
    receipts: dto.receipts ?? [],
    history: dto.history ?? [],
  };
}
