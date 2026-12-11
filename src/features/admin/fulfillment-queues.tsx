import { Alert } from "@/components/ui/alert";
import { AdminErrorState } from "@/components/ui/admin-error";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/states";
import { PaymentStatusBadge, ReservationStatusBadge } from "@/features/reservations/shared";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import type { AdminReservationSummary, PageDto } from "@/lib/api/admin/dto";
import { listReservations } from "@/lib/api/admin/endpoints";
import { useAdminResource } from "@/lib/api/admin/hooks";
import { manualAwaitingCount } from "@/lib/api/admin/manual-payments";
import { orderInfo } from "@/lib/admin/order-info";
import { useAdminSession } from "./admin-identity";

const lower = <T extends string>(s: T) => s.toLowerCase() as Lowercase<T>;

/**
 * What still has to reach a customer, in the two ways it can: collected at the store, or brought to them. Both lists and counts are the server's (oldest
 * first). People who check MonCash/NatCash receipts also see how many wait for a decision.
 */
export function FulfillmentQueues() {
  const t = useT();
  const { can } = useAdminSession();
  const verify = can("PAYMENTS_VERIFY");
  const res = useAdminResource("dashboard:fulfillment", async (signal) => {
    const ready = { status: "READY_FOR_PICKUP", sort: "OLDEST", size: 6 } as const;
    const [pickups, deliveries] = await Promise.all([listReservations({ ...ready, fulfillment: "PICKUP" }, { signal }), listReservations({ ...ready, fulfillment: "DELIVERY" }, { signal })]);
    return { pickups, deliveries };
  });
  const receipts = useAdminResource(verify ? "dashboard:receipts" : null, (signal) => manualAwaitingCount({ signal }));

  if (res.error != null && !res.data) return <AdminErrorState error={res.error} onRetry={res.reload} />;
  const waiting = receipts.data?.awaitingDecision ?? 0;
  return (
    <div className="space-y-4">
      {waiting > 0 && (
        <Alert tone="warning">
          <span className="flex flex-wrap items-center justify-between gap-3">{t("adminDelivery.dashboard.toVerify", { count: waiting })}<ButtonLink href="/admin/manual-payments" size="sm" variant="outline">{t("adminDelivery.dashboard.verify")}</ButtonLink></span>
        </Alert>
      )}
      {!res.data ? <Skeleton className="h-40 w-full" /> : (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Queue id="q-pickup" title={t("adminDelivery.dashboard.pickups")} empty={t("adminDelivery.dashboard.pickupsEmpty")} page={res.data.pickups} href="/admin/reservations?status=READY_FOR_PICKUP&fulfillment=PICKUP" />
          <Queue id="q-delivery" title={t("adminDelivery.dashboard.deliveries")} empty={t("adminDelivery.dashboard.deliveriesEmpty")} page={res.data.deliveries} href="/admin/reservations?status=READY_FOR_PICKUP&fulfillment=DELIVERY" />
        </div>
      )}
    </div>
  );
}

function Queue({ id, title, empty, page, href }: { id: string; title: string; empty: string; page: PageDto<AdminReservationSummary>; href: string }) {
  const t = useT();
  return (
    <section aria-labelledby={id} className="rounded-card border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 id={id} className="text-h3">{title} <Badge tone="info" className="ml-1">{page.totalItems}</Badge></h2>
        <Link href={href} className="text-label inline-flex min-h-9 items-center font-semibold text-brand-700 hover:underline">{t("adminDash.viewAll")}</Link>
      </div>
      {page.items.length === 0 ? <p className="text-label px-5 py-8 text-center font-normal text-ink-soft">{empty}</p> : (
        <ul className="divide-y divide-line">
          {page.items.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/reservations/${r.reference}`} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 hover:bg-sand-50">
                <span className="min-w-0 flex-1">
                  <span className="text-label block font-semibold" translate="no">{r.reference}</span>
                  <span className="text-caption block text-ink-soft">{[`${r.contact.firstName} ${r.contact.lastName}`, r.deliveryZoneName].filter(Boolean).join(" · ")}</span>
                </span>
                <ReservationStatusBadge status={lower(r.status)} order={orderInfo(r)} />
                <PaymentStatusBadge status={lower(r.paymentStatus)} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
