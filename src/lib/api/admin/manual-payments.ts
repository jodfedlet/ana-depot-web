import { newIdempotencyKey } from "../http";
import { adminApi } from "./client";
import type { PageDto } from "./dto";
import { readFromStorage, type DownloadLink } from "../storage-transfer";

/** Staff configuration and verification of MonCash / NatCash. The backend authorizes every call (`SETTINGS_MANAGE` or `PAYMENTS_VERIFY`). */
export interface PaymentMethodDto {
  method: "MONCASH" | "NATCASH";
  phone: string | null;
  enabled: boolean;
  available: boolean;
  version: number;
  updatedAt: string;
}
export interface PaymentMethodsResponse { receiptStorageConfigured: boolean; methods: PaymentMethodDto[] }

export interface ManualQueueItem {
  id: string;
  reservationId: string;
  reference: string;
  customerName: string;
  method: "MONCASH" | "NATCASH";
  status: string;
  amount: string;
  currency: string;
  receiptCount: number;
  requiresAttention: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ManualPaymentDetail {
  id: string;
  reservationId: string;
  reference: string;
  reservationStatus: string;
  reservationPaymentStatus: string;
  customer: { firstName: string; lastName: string; dialCode: string; phone: string; email: string | null };
  method: "MONCASH" | "NATCASH";
  status: string;
  amount: string;
  currency: string;
  recipientPhone: string;
  resubmissionAllowed: boolean;
  receiptCount: number;
  currentReceiptId: string | null;
  reason: string | null;
  reviewStartedByName: string | null;
  reviewStartedAt: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  verifiedAmount: string | null;
  verifiedCurrency: string | null;
  requiresAttention: boolean;
  attentionReason: string | null;
  balance: { currency: string; total: string; paid: string; due: string } | null;
  receipts: { id: string; sequence: number; contentType: string; sizeBytes: number; submittedAt: string; current: boolean }[];
  history: { id: string; type: string; from: string | null; to: string; actorKind: string; actorName: string | null; reason: string | null; receiptId: string | null; amount: string | null; currency: string | null; at: string }[];
  sameFileOnOtherPayments: number;
  createdAt: string;
  updatedAt: string;
}

type Opts = { signal?: AbortSignal };
type Write = Opts & { idempotencyKey?: string };

export const listPaymentMethods = (o?: Opts) => adminApi.get<PaymentMethodsResponse>("/settings/payment-methods", undefined, o);
export const savePaymentMethod = (method: "MONCASH" | "NATCASH", body: { phone?: string; enabled: boolean; version: number }, o?: Write) =>
  adminApi.put<PaymentMethodDto>(`/settings/payment-methods/${method}`, body, o);
export const clearPaymentMethod = (method: "MONCASH" | "NATCASH", version: number, o?: Write) =>
  adminApi.delete<PaymentMethodDto>(`/settings/payment-methods/${method}?version=${encodeURIComponent(String(version))}`, o);

export const listManualPayments = (q: { page?: number; size?: number; status?: string; method?: string; q?: string; requiresAttention?: boolean; reservationId?: string }, o?: Opts) =>
  adminApi.get<PageDto<ManualQueueItem>>("/manual-payments", q, o);
export const manualAwaitingCount = (o?: Opts) => adminApi.get<{ awaitingDecision: number }>("/manual-payments/awaiting-count", undefined, o);
export const getManualPaymentDetail = (id: string, o?: Opts) => adminApi.get<ManualPaymentDetail>(`/manual-payments/${id}`, undefined, o);
/** The API checks the permission and records the view, then answers with a short-lived link into private storage. */
export const openManualReceipt = async (id: string, receiptId: string, o?: Opts) =>
  readFromStorage(await adminApi.post<DownloadLink>(`/manual-payments/${id}/receipts/${encodeURIComponent(receiptId)}/download-url`, undefined, { signal: o?.signal }), o?.signal);
export const startManualReview = (id: string, o?: Write) => adminApi.post<ManualPaymentDetail>(`/manual-payments/${id}/start-review`, undefined, o);
export const confirmManualPayment = (id: string, amount: string, currency: string, o?: Write) => adminApi.post<ManualPaymentDetail>(`/manual-payments/${id}/confirm`, { amount, currency }, o);
export const rejectManualPayment = (id: string, reason: string, allowResubmission: boolean, o?: Write) =>
  adminApi.post<ManualPaymentDetail>(`/manual-payments/${id}/reject`, { reason, allowResubmission }, o);
export const requestManualResubmission = (id: string, reason: string, o?: Write) => adminApi.post<ManualPaymentDetail>(`/manual-payments/${id}/request-resubmission`, { reason }, o);

export { newIdempotencyKey };
