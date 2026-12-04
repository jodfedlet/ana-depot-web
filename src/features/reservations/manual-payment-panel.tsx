"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { ApiErrorState } from "@/components/ui/api-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useFormat } from "@/i18n/format";
import { useT } from "@/i18n/provider";
import { apiErrorKey, fieldErrorKey, fieldProblems, isUncertainOutcome } from "@/lib/api/errors";
import { getManualPayment, newIdempotencyKey, readOwnReceipt, submitManualReceipt, toManualPaymentView, type ManualPaymentView } from "@/lib/api/manual-payments";
import type { PayerAccess } from "@/lib/api/online-payments";
import { useApiResource } from "@/lib/api/use-resource";
import { useAction } from "@/lib/api/admin/hooks";
import { formatMoney } from "@/lib/money";
import { useLocale } from "@/i18n/provider";
import { classifyReceipt } from "@/lib/payments/receipt-file";
import { useReceiptPreview } from "@/lib/payments/use-receipt-preview";
import { canShowReceiptForm, type ManualStatus } from "@/lib/payments/manual";
import type { Tone } from "@/components/ui/badge";

const TONE: Record<ManualStatus, Tone> = {
  NOT_REQUIRED: "neutral",
  AWAITING_PAYMENT: "warning",
  RECEIPT_SUBMITTED: "info",
  UNDER_REVIEW: "info",
  CONFIRMED: "success",
  REJECTED: "danger",
  RESUBMISSION_REQUIRED: "warning",
  CANCELLED: "neutral",
};

/**
 * Instructions and receipt upload for a MonCash or NatCash payment. Renders nothing for a reservation-only order,
 * unless `absent` is set: that content is shown only after the server says this order has no manual payment.
 * The amount and the recipient number come from the server. Sending a receipt never marks the payment confirmed.
 */
export function ManualPaymentPanel({ reference, access, absent = null }: { reference: string; access: PayerAccess | null; absent?: ReactNode }) {
  const t = useT();
  const key = access ? `manual-pay:${reference}:${access.kind}:${access.kind === "guest" ? access.phone : ""}` : null;
  const res = useApiResource<ManualPaymentView | null>(key, async (signal) => {
    if (!access) return null;
    const dto = await getManualPayment(reference, access, { signal });
    if (!dto.payment) return null;
    const view = toManualPaymentView(dto.payment);
    if (!view) throw new Error("invalid");
    return view;
  });
  if (!access) return null;
  if (res.data === null && !res.loading && res.error == null) return <>{absent}</>;
  if (res.error != null && !res.data) return <ApiErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <p role="status" className="text-label font-normal text-ink-soft">{t("common.loading")}</p>;
  return <Panel view={res.data} reference={reference} access={access} reload={res.reload} />;
}

function Panel({ view, reference, access, reload }: { view: ManualPaymentView; reference: string; access: PayerAccess; reload: () => void }) {
  const t = useT();
  const locale = useLocale();
  const fmt = useFormat();
  const amount = formatMoney(view.amount, locale);
  const method = t(`manualPay.method.${view.method}`);
  const showReason = (view.status === "REJECTED" || view.status === "RESUBMISSION_REQUIRED") && view.reason;
  return (
    <section aria-labelledby="manual-pay-title" className="space-y-4 rounded-card border border-line bg-sand-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="manual-pay-title" className="text-h3">{t("manualPay.instructions.title")}</h3>
        <Badge tone={TONE[view.status]}>{t(`manualPay.status.${view.status}`)}</Badge>
      </div>
      <Alert tone="warning" title={t("manualPay.instructions.notConfirmedTitle")}>{t("manualPay.instructions.notConfirmed")}</Alert>
      <p className="text-label font-normal text-ink-soft">{t("manualPay.instructions.lead", { method })}</p>
      <dl className="grid gap-3 sm:grid-cols-2">
        <Item label={t("manualPay.instructions.reference")} value={reference} />
        <Item label={t("manualPay.instructions.method")} value={method} />
        <Item label={t("manualPay.instructions.phone")} value={view.recipientPhone} />
        <Item label={t("manualPay.instructions.amount")} value={`${amount} ${view.amount.currency}`} />
      </dl>
      <ol className="text-label list-decimal space-y-1.5 pl-5 font-normal text-ink">
        <li>{t("manualPay.instructions.s1", { method })}</li>
        <li>{t("manualPay.instructions.s2", { amount: `${amount} ${view.amount.currency}`, phone: view.recipientPhone })}</li>
        <li>{t("manualPay.instructions.s3")}</li>
        <li>{t("manualPay.instructions.s4")}</li>
      </ol>
      {showReason && <Alert tone="danger" title={t("manualPay.receipt.reasonTitle")}>{view.reason}</Alert>}
      {canShowReceiptForm(view.status, view.canSubmitReceipt) && <ReceiptForm reference={reference} access={access} replacing={view.status !== "AWAITING_PAYMENT"} onDone={reload} />}
      {view.receipts.length > 0 && <ReceiptList reference={reference} access={access} view={view} />}
      {view.history.length > 0 && (
        <div>
          <h4 className="text-label font-semibold">{t("manualPay.receipt.history")}</h4>
          <ol className="mt-2 space-y-2">
            {view.history.map((event, i) => (
              <li key={`${event.at}-${i}`} className="text-caption text-ink-soft">
                <span className="font-semibold text-ink">{t(`manualPay.event.${event.type}` as "manualPay.event.INSTRUCTIONS_ISSUED")}</span>
                {" · "}{fmt.dateTime(event.at)}
                {event.reason && <span className="mt-0.5 block text-ink">{event.reason}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-caption text-ink-muted">{label}</dt><dd className="text-label font-semibold break-all" translate="no">{value}</dd></div>;
}

function ReceiptForm({ reference, access, replacing, onDone }: { reference: string; access: PayerAccess; replacing: boolean; onDone: () => void }) {
  const t = useT();
  const action = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const key = useRef<string | null>(null);
  const picked = useRef(0);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const onFile = async (next: File | null) => {
    key.current = null; // another file is another upload
    setDone(false);
    setLocalError(null);
    setFile(next);
    setPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
    const mine = ++picked.current;
    if (!next) return;
    const bytes = new Uint8Array(await next.arrayBuffer());
    if (mine !== picked.current) return; // another file was chosen while this one was read
    const check = classifyReceipt(bytes, next.type || "");
    if (!check.ok) { setLocalError(t(`manualPay.file.${check.code}`)); return; } // a refused file is never previewed
    if (check.contentType.startsWith("image/")) setPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(next); });
  };

  const submit = async () => {
    if (!file) { setLocalError(t("manualPay.file.required")); return; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = classifyReceipt(bytes, file.type || "");
    if (!check.ok) { setLocalError(t(`manualPay.file.${check.code}`)); return; }
    setLocalError(null);
    key.current ??= newIdempotencyKey();
    const result = await action.run(() => submitManualReceipt(reference, access, file, key.current!));
    if (result.ok) { key.current = null; setDone(true); setFile(null); setPreview(null); onDone(); }
    else if (!isUncertainOutcome(result.error)) key.current = null;
  };

  const serverFields = fieldProblems(action.error);
  const serverFile = serverFields.file ? t(fieldErrorKey(serverFields.file === "too_large" || serverFields.file === "unsupported_type" || serverFields.file === "content_mismatch" || serverFields.file === "required" ? serverFields.file : "invalid")) : null;

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h4 className="text-label font-semibold">{replacing ? t("manualPay.receipt.replace") : t("manualPay.receipt.title")}</h4>
      <p className="text-caption text-ink-muted">{t("manualPay.receipt.hint")}</p>
      <input type="file" accept="image/jpeg,image/png,application/pdf" aria-label={t("manualPay.receipt.title")} className="text-label block w-full" onChange={(e) => void onFile(e.target.files?.[0] ?? null)} />
      {preview && <img src={preview} alt={t("manualPay.receipt.preview")} className="max-h-64 w-full rounded-card border border-line object-contain bg-surface" />}
      {file && !preview && <p className="text-caption text-ink-soft">{file.name}</p>}
      {(localError || serverFile) && <p role="alert" className="text-caption font-medium text-danger-fg">{localError ?? serverFile}</p>}
      {action.error != null && !serverFile && <Alert tone="danger">{t(apiErrorKey(action.error))}</Alert>}
      {done && <Alert tone="success" live="polite">{t("manualPay.receipt.success")}</Alert>}
      <Button type="submit" loading={action.pending} disabled={!!localError}>{action.pending ? t("manualPay.receipt.submitting") : replacing ? t("manualPay.receipt.replace") : t("manualPay.receipt.submit")}</Button>
    </form>
  );
}

function ReceiptList({ reference, access, view }: { reference: string; access: PayerAccess; view: ManualPaymentView }) {
  const current = view.receipts.find((r) => r.current) ?? view.receipts[view.receipts.length - 1];
  if (!current) return null;
  return <OwnReceipt key={current.id} reference={reference} access={access} receiptId={current.id} />;
}

function OwnReceipt({ reference, access, receiptId }: { reference: string; access: PayerAccess; receiptId: string }) {
  const t = useT();
  const { preview, loading, failed, open } = useReceiptPreview();
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" size="sm" loading={loading} onClick={() => open((signal) => readOwnReceipt(reference, access, receiptId, { signal }))}>{t("manualPay.receipt.view")}</Button>
      {failed && <p role="alert" className="text-caption text-danger-fg">{t("manualPay.receipt.viewError")}</p>}
      {preview?.kind === "image" && <img src={preview.url} alt={t("manualPay.receipt.preview")} className="max-h-72 w-full rounded-card border border-line object-contain bg-surface" />}
      {preview?.kind === "pdf" && <iframe title={t("manualPay.receipt.preview")} src={preview.url} className="h-80 w-full rounded-card border border-line bg-surface" />}
    </div>
  );
}
