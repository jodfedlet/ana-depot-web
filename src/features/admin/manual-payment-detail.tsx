"use client";

import { useEffect, useRef, useState } from "react";
import { AdminErrorState } from "@/components/ui/admin-error";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, TextAreaField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/states";
import { useFormat } from "@/i18n/format";
import { Link } from "@/i18n/link";
import { useT } from "@/i18n/provider";
import { apiErrorKey, isUncertainOutcome, isVersionConflict } from "@/lib/api/errors";
import { confirmManualPayment, getManualPaymentDetail, newIdempotencyKey, openManualReceipt, rejectManualPayment, requestManualResubmission, startManualReview, type ManualPaymentDetail } from "@/lib/api/admin/manual-payments";
import { useAction, useAdminResource } from "@/lib/api/admin/hooks";
import { formatHaitianPhone } from "@/lib/payments/haitian-phone";
import { rejectionReasonError } from "@/lib/payments/manual";
import { useRouteParam } from "@/lib/routing/use-route-param";
import { useMoneyText } from "./common";

export function ManualPaymentReview() {
  const id = useRouteParam();
  const t = useT();
  const res = useAdminResource(`manual-detail:${id}`, (signal) => getManualPaymentDetail(id, { signal }));
  if (res.error != null && !res.data) return <AdminErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <div role="status" aria-label={t("common.loading")}><Skeleton className="h-96 w-full" /></div>;
  return <Review payment={res.data} reload={res.reload} />;
}

function Review({ payment, reload }: { payment: ManualPaymentDetail; reload: () => void }) {
  const t = useT();
  const fmt = useFormat();
  const money = useMoneyText();
  const open = payment.status === "RECEIPT_SUBMITTED" || payment.status === "UNDER_REVIEW";
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/manual-payments" className="text-label inline-flex min-h-9 items-center font-semibold text-brand-700 underline">← {t("admin.manualPay.back")}</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-h1" translate="no">{payment.reference}</h1>
          <Badge tone={payment.status === "CONFIRMED" ? "success" : payment.status === "REJECTED" ? "danger" : "warning"}>{t(`admin.manualPay.status.${payment.status as "RECEIPT_SUBMITTED"}`)}</Badge>
        </div>
        <p className="text-label mt-2 font-normal text-ink-soft"><Link href={`/admin/reservations/${payment.reference}`} className="font-semibold text-brand-700 underline">{t("admin.manualPay.openReservation")}</Link></p>
      </div>
      <Alert tone="info">{t("admin.manualPay.confirmHint")}</Alert>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="space-y-3 rounded-card border border-line bg-surface p-5">
            <h2 className="text-h3">{t("admin.manualPay.customerTitle")}</h2>
            <p className="text-label">{payment.customer.firstName} {payment.customer.lastName}</p>
            <p className="text-label font-normal text-ink-soft">{payment.customer.dialCode} {payment.customer.phone}{payment.customer.email && <> · {payment.customer.email}</>}</p>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Item label={t("admin.manualPay.colMethod")} value={t(`admin.manualPay.method.${payment.method}`)} />
              <Item label={t("admin.manualPay.phone")} value={formatHaitianPhone(payment.recipientPhone)} />
              <Item label={t("admin.manualPay.expected")} value={money(payment.amount, payment.currency)} />
              <Item label={t("admin.manualPay.due")} value={payment.balance ? money(payment.balance.due, payment.balance.currency) : "—"} />
            </dl>
            {payment.reason && <Alert tone="warning" title={t("admin.manualPay.reasonOnFile")}>{payment.reason}</Alert>}
            {payment.verifiedAmount && <p className="text-label">{t("admin.manualPay.verified", { amount: money(payment.verifiedAmount, payment.verifiedCurrency ?? payment.currency), name: payment.decidedByName ?? "—", date: payment.decidedAt ? fmt.dateTime(payment.decidedAt) : "—" })}</p>}
            {payment.sameFileOnOtherPayments > 0 && <Alert tone="warning">{t("admin.manualPay.sameFile", { count: payment.sameFileOnOtherPayments })}</Alert>}
          </section>
          <ReceiptPreview id={payment.id} receiptId={payment.currentReceiptId} contentType={payment.receipts.find((r) => r.current)?.contentType} />
          {open && <Decision id={payment.id} amount={payment.amount} currency={payment.currency} status={payment.status} onDone={reload} />}
        </div>
        <section className="rounded-card border border-line bg-surface p-5">
          <h2 className="text-h3">{t("admin.manualPay.history")}</h2>
          <ol className="mt-3 space-y-3">
            {payment.history.map((event) => (
              <li key={event.id} className="border-b border-line pb-3 last:border-0">
                <p className="text-label font-semibold">{t(`admin.manualPay.event.${event.type as "CONFIRMED"}`)}</p>
                <p className="text-caption text-ink-soft">{fmt.dateTime(event.at)}{event.actorName ? ` · ${event.actorName}` : ""}</p>
                {event.reason && <p className="text-label mt-1 font-normal">{event.reason}</p>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-caption text-ink-muted">{label}</dt><dd className="text-label font-semibold break-all" translate="no">{value}</dd></div>;
}

function ReceiptPreview({ id, receiptId, contentType }: { id: string; receiptId: string | null; contentType?: string }) {
  const t = useT();
  const [url, setUrl] = useState<string | null>(null);
  const [type, setType] = useState(contentType ?? "");
  const [error, setError] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (!receiptId) return <Alert tone="warning">{t("admin.manualPay.noReceipt")}</Alert>;
  const open = async () => {
    setError(false);
    try {
      const body = await openManualReceipt(id, receiptId);
      setType(body.contentType);
      const blob = new Blob([body.bytes], { type: body.contentType });
      setUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(blob); });
    } catch {
      setError(true);
    }
  };
  return (
    <section className="space-y-3 rounded-card border border-line bg-surface p-5">
      <h2 className="text-h3">{t("admin.manualPay.receiptTitle")}</h2>
      <Button type="button" variant="outline" onClick={() => void open()}>{t("admin.manualPay.openReceipt")}</Button>
      {error && <p role="alert" className="text-caption text-danger-fg">{t("admin.manualPay.receiptError")}</p>}
      {url && type.startsWith("image/") && <img src={url} alt={t("admin.manualPay.receiptTitle")} className="max-h-[32rem] w-full rounded-card border border-line object-contain" />}
      {url && type === "application/pdf" && <iframe title={t("admin.manualPay.receiptTitle")} src={url} className="h-[32rem] w-full rounded-card border border-line" />}
    </section>
  );
}

function Decision({ id, amount, currency, status, onDone }: { id: string; amount: string; currency: string; status: string; onDone: () => void }) {
  const t = useT();
  const money = useMoneyText();
  const action = useAction();
  const key = useRef<string | null>(null);
  const [reason, setReason] = useState("");
  const [allow, setAllow] = useState(true);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const nextKey = () => (key.current ??= newIdempotencyKey());
  const finish = (ok: boolean, error?: unknown) => {
    if (ok) { key.current = null; setReason(""); onDone(); return; }
    if (!isUncertainOutcome(error)) key.current = null;
  };

  const confirm = async () => {
    if (!ack) return;
    const result = await action.run(() => confirmManualPayment(id, amount, currency, { idempotencyKey: nextKey() }));
    finish(result.ok, result.ok ? undefined : result.error);
  };
  const reject = async () => {
    const problem = rejectionReasonError(reason);
    if (problem) { setReasonError(t(problem === "required" ? "admin.manualPay.reasonRequired" : "admin.manualPay.reasonTooLong")); return; }
    setReasonError(null);
    const result = await action.run(() => rejectManualPayment(id, reason.trim(), allow, { idempotencyKey: nextKey() }));
    finish(result.ok, result.ok ? undefined : result.error);
  };
  const ask = async () => {
    const problem = rejectionReasonError(reason);
    if (problem) { setReasonError(t(problem === "required" ? "admin.manualPay.reasonRequired" : "admin.manualPay.reasonTooLong")); return; }
    setReasonError(null);
    const result = await action.run(() => requestManualResubmission(id, reason.trim(), { idempotencyKey: nextKey() }));
    finish(result.ok, result.ok ? undefined : result.error);
  };

  return (
    <section className="space-y-4 rounded-card border border-line bg-surface p-5">
      <h2 className="text-h3">{t("admin.manualPay.decisionTitle")}</h2>
      <p className="text-label font-normal text-ink-soft">{t("admin.manualPay.decisionAmount", { amount: money(amount, currency) })}</p>
      {status === "RECEIPT_SUBMITTED" && <Button type="button" variant="outline" loading={action.pending} onClick={() => void action.run(() => startManualReview(id, { idempotencyKey: nextKey() })).then((r) => finish(r.ok, r.ok ? undefined : r.error))}>{t("admin.manualPay.startReview")}</Button>}
      <Checkbox label={t("admin.manualPay.ackAmount")} checked={ack} onChange={(e) => setAck(e.target.checked)} />
      <Button type="button" loading={action.pending} disabled={!ack} onClick={() => void confirm()}>{t("admin.manualPay.confirm")}</Button>
      <TextAreaField label={t("admin.manualPay.reason")} hint={t("admin.manualPay.reasonHint")} value={reason} error={reasonError ?? undefined} onChange={(e) => { setReason(e.target.value); setReasonError(null); }} />
      <Checkbox label={t("admin.manualPay.allowResubmit")} checked={allow} onChange={(e) => setAllow(e.target.checked)} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="danger" loading={action.pending} onClick={() => void reject()}>{t("admin.manualPay.reject")}</Button>
        <Button type="button" variant="outline" loading={action.pending} onClick={() => void ask()}>{t("admin.manualPay.askAgain")}</Button>
      </div>
      {action.error != null && <Alert tone="danger">{t(isVersionConflict(action.error) ? "admin.manualPay.conflict" : apiErrorKey(action.error))}</Alert>}
    </section>
  );
}
