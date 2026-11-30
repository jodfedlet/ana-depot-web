import { adminApi } from "./client";
import type { PageDto } from "./dto";

/** The team's in-app notifications (`/api/v1/admin/alerts`). The backend returns only the alerts the caller's permissions allow. */
export type AlertType = "RESERVATION_NEW" | "PAYMENT_REQUIRED" | "RECEIPT_SUBMITTED" | "RECEIPT_RESUBMITTED" | "PAYMENT_NEEDS_ATTENTION" | "RESERVATION_CANCELLED_BY_CUSTOMER";
export interface StaffAlertDto { id: string; type: AlertType; reservationId: string | null; manualPaymentId: string | null; reference: string | null; createdAt: string; acknowledgedAt: string | null }

type Opts = { signal?: AbortSignal };
export const listAlerts = (q: { page?: number; size?: number; onlyOpen?: boolean }, o?: Opts) => adminApi.get<PageDto<StaffAlertDto>>("/alerts", q, o);
export const alertsCount = (o?: Opts) => adminApi.get<{ open: number }>("/alerts/count", undefined, o);
export const acknowledgeAlert = (id: string, o?: Opts) => adminApi.post<{ acknowledged: number }>(`/alerts/${id}/acknowledge`, {}, o);
export const acknowledgeAllAlerts = (o?: Opts) => adminApi.post<{ acknowledged: number }>("/alerts/acknowledge-all", {}, o);

/** Where an alert leads: payment alerts open the payment, the others the reservation. Null when the alert carries nothing to open. */
export function alertHref(a: Pick<StaffAlertDto, "type" | "reference" | "manualPaymentId">): string | null {
  const payment = a.type === "PAYMENT_REQUIRED" || a.type === "RECEIPT_SUBMITTED" || a.type === "RECEIPT_RESUBMITTED" || a.type === "PAYMENT_NEEDS_ATTENTION";
  if (payment && a.manualPaymentId) return `/admin/manual-payments/${a.manualPaymentId}`;
  return a.reference ? `/admin/reservations/${a.reference}` : null;
}
