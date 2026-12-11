
import { Lock } from "lucide-react";
import { useSearchParams } from "react-router";
import { useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { ApiErrorState } from "@/components/ui/api-error";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { OrderLines } from "@/components/ui/order-lines";
import { OrderSummary } from "@/features/checkout/order-summary";
import { Skeleton } from "@/components/ui/states";
import { useFormat } from "@/i18n/format";
import { Link } from "@/components/navigation/link";
import { useAppRouter } from "@/components/navigation/use-app-router";
import { useT } from "@/i18n/provider";
import { apiErrorKey, isSessionProblem } from "@/lib/api/errors";
import { toCustomerReservation } from "@/lib/api/map-reservation";
import { lookupReservation } from "@/lib/api/public";
import { useTrackedReservation } from "@/lib/api/reservation-hooks";
import { useSession } from "@/lib/auth/use-session";
import { useOnline } from "@/lib/pwa/store";
import { normalizeReference, rememberAccess } from "@/lib/reservations/access-store";
import type { ReservationStatus } from "@/lib/reservations/types";
import { focusFirstInvalid, isBlank } from "@/lib/validation";
import { CancelReservation } from "./cancel-reservation";
import { ChangePaymentMethod } from "./change-payment-method";
import { Receiving, receivingTitleKey } from "./receiving";
import { ManualPaymentPanel } from "./manual-payment-panel";
import { OnlinePayPanel } from "@/features/payments/online-pay-panel";
import { usePayerAccess } from "@/lib/api/online-payment-hooks";
import { ReservationStatusPanel } from "./status-panel";
import { PaymentBalances, PaymentHistory, PaymentStatusBadge, ReservationStatusBadge, SectionCard, Timeline, orderLinesOf, useCustomerTimeline } from "./shared";

/** Nothing more will happen to these: the page offers where to go next. */
const FINISHED: ReservationStatus[] = ["collected", "rejected", "cancelled", "expired"];

/** /reservations — guest lookup. The reference alone is never enough: the phone number is verified by the server too. */
export function LookupForm() {
  const t = useT();
  const router = useAppRouter();
  const { session } = useSession();
  const online = useOnline();
  const formRef = useRef<HTMLFormElement>(null);
  const [reference, setReference] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<{ reference?: string; phone?: string }>({});
  const [failure, setFailure] = useState<string>();
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (isBlank(reference)) next.reference = t("validation.reference");
    if (isBlank(phone)) next.phone = t("validation.phone");
    setErrors(next);
    setFailure(undefined);
    if (Object.keys(next).length) { window.setTimeout(() => focusFirstInvalid(formRef.current)); return; }
    setLoading(true);
    try {
      const dto = await lookupReservation(reference.trim(), phone.trim());
      if (!toCustomerReservation(dto)) throw new Error("unreadable");
      rememberAccess(dto.reference, phone.trim());
      router.push(`/reservations/${encodeURIComponent(dto.reference)}`);
    } catch (err) {
      // Unknown reference and wrong phone are the same answer from the server and the same message here.
      setFailure(t(apiErrorKey(err)));
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-h1">{t("track.lookup.title")}</h1>
      <p className="text-body mt-2 text-ink-soft">{t("track.lookup.intro")}</p>
      {session && (
        <Alert tone="info" className="mt-5" title={t("track.lookup.signedIn")}>
          <Link href="/account/reservations" className="font-semibold underline underline-offset-2">{t("track.lookup.account")}</Link>
        </Alert>
      )}
      <form method="post" ref={formRef} onSubmit={submit} noValidate className="ticket mt-6 space-y-5 p-5 sm:p-7">
        {failure && <Alert tone="danger" live="assertive" title={t("track.lookup.errorTitle")}>{failure}</Alert>}
        <TextField label={t("track.lookup.reference")} hint={t("track.lookup.referenceHint")} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={reference} onChange={(e) => { setReference(e.target.value); setErrors((x) => ({ ...x, reference: undefined })); }} error={errors.reference} />
        <TextField label={t("track.lookup.phone")} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setErrors((x) => ({ ...x, phone: undefined })); }} error={errors.phone} />
        {!online && <Alert tone="warning" live="polite">{t("pwa.lookupOffline")}</Alert>}
        <Button type="submit" size="lg" full loading={loading} disabled={!online}>{t("track.lookup.submit")}</Button>
        <p className="text-caption flex gap-2 text-ink-muted"><Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />{t("track.lookup.privacy")}</p>
      </form>
      <p className="text-label mt-4 text-center"><Link href="/info/contact" className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">{t("product.closedContact")}</Link></p>
    </div>
  );
}

function Gate({ reference, verify }: { reference: string; verify: (phone: string) => Promise<import("@/lib/api/http").ApiError | null> }) {
  const t = useT();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBlank(phone)) { setError(t("validation.phone")); return; }
    setError(undefined);
    setLoading(true);
    const failure = await verify(phone.trim());
    // On success the detail view replaces this gate; on failure the answer is the same whether or not the reference exists.
    if (failure) { setError(t(apiErrorKey(failure))); setLoading(false); }
  };
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-h1">{t("track.gate.title")}</h1>
      <p className="text-body mt-2 text-ink-soft">{t("track.gate.text")}</p>
      <form method="post" onSubmit={submit} noValidate className="ticket mt-6 space-y-5 p-5 sm:p-7">
        <TextField label={t("track.lookup.reference")} value={reference} readOnly />
        <TextField label={t("track.lookup.phone")} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setError(undefined); }} error={error} />
        <Button type="submit" size="lg" full loading={loading}>{t("track.gate.submit")}</Button>
      </form>
    </div>
  );
}

/**
 * /reservations/[reference]. Everything shown is what the API answers now: for a guest, to reference + phone; for a signed-in owner opening
 * a reservation from their account (`?mine=<id>`), to the session. Internal notes, staff names and ledger entries are not in the response.
 */
export function CustomerReservationDetail({ reference }: { reference: string }) {
  const t = useT();
  const fmt = useFormat();
  const { session } = useSession();
  const mineId = useSearchParams()[0].get("mine") ?? undefined;
  const ref = normalizeReference(reference);
  const { outcome, loading, error, reload, verify } = useTrackedReservation(ref, mineId);
  const payAccess = usePayerAccess(ref, !!mineId);
  const view = outcome?.kind === "ready" ? outcome.view : null;
  const timeline = useCustomerTimeline(view?.events ?? [], view?.order?.method === "delivery");

  if (error != null) {
    return isSessionProblem(error) && mineId
      ? <Alert tone="warning" live="polite" title={t("apiErrors.session_expired")}><Link href={`/auth/login?next=${encodeURIComponent(`/reservations/${ref}?mine=${mineId}`)}`} className="font-semibold underline underline-offset-2">{t("nav.signIn")}</Link></Alert>
      : <ApiErrorState error={error} onRetry={reload} />;
  }
  if (loading || !outcome) return <div role="status" aria-label={t("common.loading")}><Skeleton className="h-10 w-72" /><Skeleton className="mt-6 h-64 w-full" /></div>;
  // Same screen whether the reference does not exist or the viewer is not verified (no enumeration).
  if (!view) return <Gate reference={ref} verify={verify} />;

  const latestMessage = [...view.events].reverse().find((e) => e.note);
  return (
    <div className="space-y-6">
      <div className="border-b border-ink pb-5">
        <Link href={session ? "/account/reservations" : "/reservations"} className="text-label inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">← {session ? t("track.detail.allReservations") : t("track.detail.back")}</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-h1 break-words" translate="no">{t("track.detail.title", { reference: view.reference })}</h1>
          <ReservationStatusBadge status={view.status} order={view.order} />
        </div>
        <p className="text-body mt-1 text-ink-soft">{t("track.detail.submittedOn", { date: fmt.date(view.createdAt) })}</p>
      </div>

      <ReservationStatusPanel view={view} />
      {FINISHED.includes(view.status) && (
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/products">{t("cart.continueBrowsing")}</ButtonLink>
          <ButtonLink href="/info/contact" variant="outline">{t("product.closedContact")}</ButtonLink>
        </div>
      )}
      {view.expiresAt && view.status === "ready_for_pickup" && view.order?.method !== "delivery" && <Alert tone="info">{t("track.detail.expiresOn", { date: fmt.date(view.expiresAt) })}</Alert>}

      {view.canCancel && (
        <section aria-labelledby="cancel-title" className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-4">
          <div className="min-w-0"><h2 id="cancel-title" className="text-label font-semibold">{t("track.cancel.title")}</h2><p className="text-caption text-ink-soft">{t("track.cancel.note")}</p></div>
          <CancelReservation reference={view.reference} phone={view.customer.phone} onDone={reload} />
        </section>
      )}

      {latestMessage?.note && (
        <section aria-labelledby="msg-title" className="border-l-3 border-brand-700 bg-brand-50 p-4">
          <h2 id="msg-title" className="text-label font-semibold text-brand-700">{t("track.detail.messages")}</h2>
          <p className="text-body mt-1 text-ink">{latestMessage.note}</p>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <SectionCard title={t("track.detail.items")}>
            <OrderLines lines={orderLinesOf(view)} />
            <OrderSummary className="mt-4 border-t border-line pt-3" subtotal={view.order?.itemsSubtotal[0] ?? view.totals[0]} fee={view.order?.delivery?.fee ?? null} total={view.totals[0]} />
          </SectionCard>
          <SectionCard title={t("track.detail.timeline")}>
            <Timeline entries={timeline} label={t("track.detail.timeline")} storeMessageLabel={t("events.storeMessage")} />
          </SectionCard>
        </div>
        <div className="space-y-6">
          <SectionCard title={t("track.detail.payment")}>
            <dl className="text-label space-y-2 font-normal">
              <div className="flex items-center justify-between gap-3"><dt className="text-ink-soft">{t("track.detail.paymentStatus")}</dt><dd><PaymentStatusBadge status={view.payment.status} due={{ method: view.order?.paymentMethod, order: view.status }} /></dd></div>
            </dl>
            <div className="mt-3 border-t border-line pt-3"><PaymentBalances balances={view.balances} /></div>
            <div className="mt-3 border-t border-line pt-3">
              <h3 className="text-label mb-2 font-semibold">{t("track.detail.paymentsTitle")}</h3>
              <PaymentHistory payments={view.payments} />
            </div>
            <div className="mt-3 space-y-3">
              <ManualPaymentPanel reference={view.reference} access={payAccess} />
              <OnlinePayPanel view={view} access={payAccess} />
              <ChangePaymentMethod view={view} onDone={reload} />
            </div>
          </SectionCard>
          <SectionCard title={t(receivingTitleKey(view))}>
            <Receiving view={view} />
          </SectionCard>
          <SectionCard title={t("track.detail.contact")}>
            <p className="text-label">{view.customer.name}</p>
            <p className="text-label font-normal text-ink-soft">{view.customer.phone}{view.customer.email && <><br />{view.customer.email}</>}</p>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
