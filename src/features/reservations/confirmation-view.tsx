import { Check, CheckCircle2, Copy, PackageOpen } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { OrderLines } from "@/components/ui/order-lines";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useAppRouter } from "@/components/navigation/use-app-router";
import { OrderSummary } from "@/features/checkout/order-summary";
import { OnlinePayPanel } from "@/features/payments/online-pay-panel";
import { useFormat } from "@/i18n/format";
import { useT } from "@/i18n/provider";
import type { ReservationViewDto } from "@/lib/api/dto";
import { toCustomerReservation } from "@/lib/api/map-reservation";
import { usePayerAccess } from "@/lib/api/online-payment-hooks";
import { useSession } from "@/lib/auth/use-session";
import { recallSubmittedRaw } from "@/lib/reservations/access-store";
import type { CustomerReservation } from "@/lib/reservations/customer-view";
import { ChangePaymentMethod } from "./change-payment-method";
import { ManualPaymentPanel } from "./manual-payment-panel";
import { Receiving, receivingTitleKey } from "./receiving";
import { SectionCard, orderLinesOf } from "./shared";
import { ReservationStatusPanel } from "./status-panel";

const subscribeNever = () => () => {};

/**
 * Shown right after the order is placed. It displays the server's OWN answer to the submission (the 201 body, kept for this tab), so it costs no extra request, and states
 * only what the server said: the order is recorded; the money is a separate matter, shown from the payment status. Nothing is claimed as paid or shipped unless it says so.
 * Opened without that answer (another browser or tab) it points to tracking, which asks the server with reference + phone.
 */
export function ConfirmationView({ reference }: { reference: string }) {
  const t = useT();
  const fmt = useFormat();
  const router = useAppRouter();
  const { session } = useSession();
  // sessionStorage exists only in the browser: `undefined` while rendering on the server / hydrating, then the stored answer or null
  const raw = useSyncExternalStore(subscribeNever, () => recallSubmittedRaw(reference), () => undefined);
  const view = useMemo<CustomerReservation | null | undefined>(() => (raw === undefined ? undefined : raw === null ? null : toCustomerReservation(JSON.parse(raw) as ReservationViewDto)), [raw]);
  const [copied, setCopied] = useState(false);
  const payAccess = usePayerAccess(reference);

  if (view === undefined) return <div role="status" aria-label={t("common.loading")}><Skeleton className="h-10 w-80" /><Skeleton className="mt-6 h-64 w-full" /></div>;
  if (view === null) {
    // Opened without the access this tab holds (another browser, or a closed tab): the tracking page asks for the phone number.
    return (
      <EmptyState icon={<PackageOpen aria-hidden />} title={t("reserve.confirmation.notFoundTitle")} description={t("reserve.confirmation.notFoundText")}>
        <ButtonLink href={`/reservations/${encodeURIComponent(reference)}`}>{t("nav.trackReservation")}</ButtonLink>
      </EmptyState>
    );
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(view.reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable: the reference is selectable text */
    }
  };
  const delivery = view.order?.method === "delivery";
  const trackingPath = `/reservations/${encodeURIComponent(view.reference)}`;
  const cardDue = view.order?.paymentMethod === "STRIPE_CHECKOUT" && view.payment.status !== "paid";
  const subtotal = view.order?.itemsSubtotal[0] ?? view.totals[0];

  return (
    <div className="space-y-8">
      <header className="border-b border-ink pb-5">
        <CheckCircle2 aria-hidden className="size-9 text-success-fg" />
        <h1 className="text-h1 mt-3 text-balance">{t("reserve.confirmation.title")}</h1>
        <p className="text-body mt-2 max-w-xl text-ink-soft">{t("reserve.confirmation.lead", { date: fmt.date(view.createdAt) })}</p>
      </header>

      {cardDue && (
        <Alert tone="warning" title={t("reserve.confirmation.unpaidTitle")}>
          <p>{t("reserve.confirmation.unpaidText")}</p>
          <div className="mt-3 space-y-3">
            <OnlinePayPanel view={view} access={payAccess} />
            <ChangePaymentMethod view={view} onDone={() => router.push(trackingPath)} />
          </div>
        </Alert>
      )}

      <div>
        <ReservationStatusPanel view={view} action={
          <Button variant="outline" size="sm" onClick={copy}>
            {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
            {copied ? t("common.copied") : t("common.copy")}
          </Button>
        } />
        <p className="text-caption mt-2 text-ink-soft">{t("reserve.confirmation.keepReference")}</p>
        <span role="status" className="sr-only">{copied ? t("common.copied") : ""}</span>
      </div>

      {(view.order?.paymentMethod === "MONCASH" || view.order?.paymentMethod === "NATCASH") && <ManualPaymentPanel reference={view.reference} access={payAccess} />}

      <section aria-labelledby="next-title">
        <h2 id="next-title" className="text-h2">{t("reserve.confirmation.nextTitle")}</h2>
        <ol className="mt-4 border-t border-ink">
          {([delivery ? "reserve.confirmation.d1" : "reserve.confirmation.p1", delivery ? "reserve.confirmation.d2" : "reserve.confirmation.p2", view.customer.email ? "reserve.confirmation.byEmail" : "reserve.confirmation.byTracking"] as const).map((key, i) => (
            <li key={key} className="flex gap-4 border-b border-line py-3">
              <span aria-hidden className="text-figure w-6 shrink-0 text-2xl text-brand-700">{i + 1}</span>
              <p className="text-body">{t(key)}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <SectionCard title={t("reserve.review.items")}>
          <OrderLines lines={orderLinesOf(view)} />
          <OrderSummary className="mt-4 border-t border-line pt-3" subtotal={subtotal} fee={view.order?.delivery?.fee ?? null} total={view.totals[0]} />
        </SectionCard>
        <div className="space-y-6">
          <SectionCard title={t(receivingTitleKey(view))}><Receiving view={view} /></SectionCard>
          <SectionCard title={t("track.detail.contact")}>
            <p className="text-label">{view.customer.name}</p>
            <p className="text-label font-normal text-ink-soft">{view.customer.phone}{view.customer.email && <> · {view.customer.email}</>}</p>
          </SectionCard>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <ButtonLink href={trackingPath} size="lg">{t("reserve.confirmation.track")}</ButtonLink>
        <ButtonLink href="/products" size="lg" variant="outline">{t("reserve.confirmation.continue")}</ButtonLink>
        {!session && <ButtonLink href="/auth/sign-up" size="lg" variant="ghost">{t("reserve.confirmation.createAccount")}</ButtonLink>}
      </div>
    </div>
  );
}
