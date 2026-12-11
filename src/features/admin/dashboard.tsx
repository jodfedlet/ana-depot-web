
import { MapPin } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { AdminErrorState } from "@/components/ui/admin-error";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/states";
import { ReservationStatusBadge, reservationStatusTone } from "@/features/reservations/shared";
import { launchReadiness } from "@/lib/admin/launch-readiness";
import { useFormat } from "@/i18n/format";
import { Link } from "@/components/navigation/link";
import { useLText, useT } from "@/i18n/provider";
import { useAdminResource } from "@/lib/api/admin/hooks";
import { NotificationsAlert } from "./notifications";
import { useAdminSession } from "./admin-identity";
import { FulfillmentQueues } from "./fulfillment-queues";
import { useStatusName } from "./order-labels";
import { orderInfo } from "@/lib/admin/order-info";
import { getPickupSettings, listDeliveryZones, listInventory, listReservations, reportOverview, reportProducts, reportReservations, reportSales } from "@/lib/api/admin/endpoints";
import { ReservationTrend, RevenueTrend, StatusDonut } from "./dashboard-charts";
import { cn } from "@/lib/cn";
import { reservationStatuses, type ReservationStatus as UiStatus } from "@/lib/reservations/types";
import { CurrencyFigures, PeriodFilter, RefreshButton, useMoneyText, useUrlState } from "./common";

const toneBar: Record<string, string> = { warning: "bg-warning-fg", info: "bg-info-fg", success: "bg-success-fg", brand: "bg-brand-700", danger: "bg-danger-fg", neutral: "bg-line-strong" };
const lower = (s: string) => s.toLowerCase() as UiStatus;
const OPEN = ["PENDING_REVIEW", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP"] as const;

/**
 * The administration home. Every figure is a server-side aggregate from the reporting API (or a short list from the list endpoints): nothing is computed from a
 * downloaded dataset, nothing is invented, and HTG and USD are always shown apart. Where the API has no figure (a total of balances due) the screen says so.
 */
function FullDashboard({ canSettings }: { canSettings: boolean }) {
  const t = useT();
  const lt = useLText();
  const fmt = useFormat();
  const money = useMoneyText();
  const url = useUrlState("/admin/dashboard");
  const statusName = useStatusName();
  const from = url.get("from"), to = url.get("to");
  const range = { from: from || undefined, to: to || undefined };

  const res = useAdminResource(`dashboard:${from}:${to}:${canSettings}`, async (signal) => {
    const settle = async <T,>(job: Promise<T>) => {
      try { return { ok: true as const, value: await job }; }
      catch (error) { if (signal.aborted) throw error; return { ok: false as const, error }; }
    };
    const [overviewR, topR, salesR, statusR, pendingR, readyR, recentR, lowR, outR, pickupR, zonesR] = await Promise.all([
      settle(reportOverview(range, { signal })),
      settle(reportProducts({ ...range, limit: 5 }, { signal })),
      settle(reportSales({ ...range, groupBy: "DAY" }, { signal })),
      settle(reportReservations(range, { signal })),
      settle(listReservations({ status: "PENDING_REVIEW", sort: "OLDEST", size: 5 }, { signal })),
      settle(listReservations({ status: "READY_FOR_PICKUP", sort: "OLDEST", size: 20 }, { signal })),
      settle(listReservations({ size: 5 }, { signal })),
      settle(listInventory({ state: "LOW", size: 5 }, { signal })),
      settle(listInventory({ state: "OUT", size: 5 }, { signal })),
      settle(canSettings ? getPickupSettings({ signal }) : Promise.resolve(null)),
      settle(listDeliveryZones({ signal })),
    ]);
    if (!overviewR.ok) throw overviewR.error;
    const empty = { items: [], page: 0, size: 0, totalItems: 0, totalPages: 0 };
    const sectionError = [topR, salesR, statusR, pendingR, readyR, recentR, lowR, outR, pickupR, zonesR].find((part) => !part.ok)?.error ?? null;
    return {
      overview: overviewR.value,
      top: topR.ok ? topR.value : { period: overviewR.value.period, rows: [] },
      sales: salesR.ok ? salesR.value : null,
      reservationReport: statusR.ok ? statusR.value : null,
      pending: pendingR.ok ? pendingR.value : empty,
      ready: readyR.ok ? readyR.value : empty,
      recent: recentR.ok ? recentR.value : empty,
      low: lowR.ok ? lowR.value : empty,
      out: outR.ok ? outR.value : empty,
      pickup: pickupR.ok ? pickupR.value : null,
      // unknown (failed) is not "closed": the banner is only shown on a definite answer
      deliveryOpen: zonesR.ok ? zonesR.value.deliveryEnabled && zonesR.value.zones.some((z) => z.status === "ACTIVE") : null,
      sectionError,
      loadedAt: new Date(),
    };
  });

  if (res.error != null && !res.data) return <AdminErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <div role="status" aria-label={t("adminCommon.loading")}><Skeleton className="h-24 w-full" /><Skeleton className="mt-4 h-64 w-full" /></div>;
  const { overview, top, sales, reservationReport, pending, ready, recent, low, out, pickup, deliveryOpen, sectionError, loadedAt } = res.data;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Port-au-Prince", year: "numeric", month: "2-digit", day: "2-digit" }).format(loadedAt);
  const shift = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Port-au-Prince", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(loadedAt.getTime() - days * 86400000));
  const awaiting = ready.items.filter((r) => r.paymentStatus !== "PAID").slice(0, 5);
  const pickupState = !pickup ? "none" : !pickup.enabled ? "off" : pickup.location?.storeName && pickup.location.addressLine && pickup.location.city && pickup.location.phone ? "on" : "none";
  const launch = launchReadiness({ pickup, canReadSettings: canSettings, activeProducts: overview.activeProducts });

  return (
    <div className="space-y-8" aria-busy={res.loading}>
      {res.error != null && <AdminErrorState error={res.error} onRetry={res.reload} />}
      {pickup && pickupState !== "on" && deliveryOpen === false && (
        <section aria-labelledby="closed-title" className="flex flex-col gap-4 border-l-3 border-warning-fg bg-warning-bg p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="closed-title" className="text-h3">{t("adminDelivery.dashboard.closedTitle")}</h2>
            <p className="text-label mt-1 font-normal text-ink-soft">{t("adminDelivery.dashboard.closedText")}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <ButtonLink href="/admin/pickup-settings">{t("adminDash.closedAction")}</ButtonLink>
            <ButtonLink href="/admin/delivery" variant="outline">{t("adminDelivery.dashboard.deliveryAction")}</ButtonLink>
          </div>
        </section>
      )}
      <NotificationsAlert />

      {/* What is happening now: the open orders as the path they travel, oldest stage first. */}
      <section aria-labelledby="open-title">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id="open-title" className="text-h3">{t("adminDash.openNow")}</h2>
          <p className="text-caption text-ink-soft">{t("adminDash.openNowNote")}</p>
        </div>
        <ol className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line lg:grid-cols-4">
          {OPEN.map((s) => (
            <li key={s} className="bg-surface">
              <Link href={`/admin/reservations?status=${s}`} className="group relative flex h-full flex-col justify-between gap-2 p-4 hover:bg-sand-50 sm:p-5">
                <span aria-hidden className={cn("absolute inset-x-0 top-0 h-1", toneBar[reservationStatusTone[lower(s)]])} />
                <p className="text-label font-normal text-ink-soft underline-offset-4 group-hover:text-ink group-hover:underline">{s === "READY_FOR_PICKUP" ? t("adminDelivery.dashboard.readyCard") : t(`status.${lower(s)}`)}</p>
                <p className="text-figure text-[2.5rem]">{overview.openNow[s] ?? 0}</p>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {overview.openWork && (
        <section aria-labelledby="work-title" data-testid="open-work">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="work-title" className="text-h3">{t("adminDelivery.dashboard.workTitle")}</h2>
            <p className="text-caption text-ink-soft">{t("adminDelivery.dashboard.workNote")}</p>
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line md:grid-cols-3 xl:grid-cols-6">
            {([
              ["unpaid", "workUnpaid", null],
              ["paid", "workPaid", null],
              ["readyForPickup", "workPickup", "/admin/reservations?status=READY_FOR_PICKUP&fulfillment=PICKUP"],
              ["readyForDispatch", "workDispatch", "/admin/reservations?status=READY_FOR_PICKUP&fulfillment=DELIVERY"],
              ["outForDelivery", "workOut", "/admin/reservations?status=READY_FOR_PICKUP&fulfillment=DELIVERY"],
              ["deliveryRetry", "workRetry", "/admin/reservations?status=READY_FOR_PICKUP&fulfillment=DELIVERY"],
            ] as const).map(([key, label, href]) => {
              const n = overview.openWork?.[key] ?? 0;
              const body = (
                <>
                  <p className="text-label font-normal text-ink-soft">{t(`adminDelivery.dashboard.${label}`)}</p>
                  <p className={cn("text-figure text-[2rem]", key === "deliveryRetry" && n > 0 && "text-danger-fg")}>{n}</p>
                </>
              );
              return <li key={key} className="bg-surface">{href ? <Link href={href} className="flex h-full flex-col justify-between gap-2 p-4 hover:bg-sand-50">{body}</Link> : <div className="flex h-full flex-col justify-between gap-2 p-4">{body}</div>}</li>;
            })}
          </ul>
        </section>
      )}

      {sectionError != null && <AdminErrorState error={sectionError} onRetry={res.reload} />}

      <FulfillmentQueues />

      {/* What needs a person next. */}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section aria-labelledby="attn-title" className="rounded-card border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 id="attn-title" className="text-h3">{t("adminDash.needsAttention")} <Badge tone="warning" className="ml-1">{overview.openNow.PENDING_REVIEW ?? 0}</Badge></h2>
            <Link href="/admin/reservations?status=PENDING_REVIEW" className="text-label font-semibold text-brand-700 hover:underline">{t("adminDash.viewAll")}</Link>
          </div>
          {pending.items.length === 0 ? <p className="text-label px-5 py-8 text-center font-normal text-ink-soft">{t("adminDash.needsAttentionEmpty")}</p> : (
            <ul className="divide-y divide-line">
              {pending.items.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-label font-semibold" translate="no">{r.reference}</p>
                    <p className="text-caption text-ink-soft">{r.contact.firstName} {r.contact.lastName} · {fmt.dateTime(r.createdAt)}</p>
                    <p className="text-caption text-ink-soft">{r.balances.map((b) => money(b.total, b.currency)).join(" · ")}</p>
                  </div>
                  <ButtonLink href={`/admin/reservations/${r.reference}`} variant="outline" size="sm">{t("adminDash.review")}</ButtonLink>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="await-title" className="rounded-card border border-line bg-surface">
          <div className="border-b border-line px-5 py-4">
            <h2 id="await-title" className="text-h3">{t("adminDash.awaitingPayment")}</h2>
            <p className="text-caption mt-1 text-ink-muted">{t("adminDash.awaitingPaymentNote")}</p>
          </div>
          {awaiting.length === 0 ? <p className="text-label px-5 py-8 text-center font-normal text-ink-soft">{t("adminDash.awaitingEmpty")}</p> : (
            <ul className="divide-y divide-line">
              {awaiting.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/reservations/${r.reference}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-sand-50">
                    <div className="min-w-0 flex-1"><p className="text-label font-semibold" translate="no">{r.reference}</p><p className="text-caption text-ink-soft">{r.contact.firstName} {r.contact.lastName}</p></div>
                    <p className="text-caption text-right text-ink">{r.balances.filter((b) => b.due !== "0.00").map((b) => money(b.due, b.currency)).join(" · ") || "—"}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Operational issues: stock, pickup, what is still missing before opening. */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-6">
        <section aria-labelledby="stk-t" className="rounded-card border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4"><h2 id="stk-t" className="text-h3">{t("adminDash.stock")}</h2><Link href="/admin/inventory" className="text-label font-semibold text-brand-700 hover:underline">{t("admin.dashboard.viewInventory")}</Link></div>
          <dl className="grid grid-cols-2 gap-px bg-line text-center sm:grid-cols-5">
            {([["stockOk", overview.stock.ok], ["stockLow", overview.stock.low], ["stockOut", overview.stock.out], ["stockUntracked", overview.stock.untracked], ["stockNoRecord", overview.stock.activeProductsWithoutStockRecord]] as const).map(([k, n]) => (
              <div key={k} className="bg-surface p-3"><dt className="text-caption text-ink-soft">{t(`adminDash.${k}`)}</dt><dd className="font-display text-2xl tabular-nums">{n}</dd></div>
            ))}
          </dl>
          <div className="grid gap-px bg-line sm:grid-cols-2">
            {([["out", out.items, "danger", t("adminDash.stockOut")], ["low", low.items, "warning", t("adminDash.stockLow")]] as const).map(([k, list, tone, title]) => (
              <div key={k} className="bg-surface p-5">
                <p className="text-label flex items-center gap-2 font-semibold">{title} <Badge tone={tone}>{k === "out" ? out.totalItems : low.totalItems}</Badge></p>
                {list.length === 0 ? <p className="text-caption mt-2 text-ink-soft">—</p> : (
                  <ul className="mt-2 space-y-1.5">{list.map((p) => <li key={p.id}><Link href={`/admin/inventory?productId=${encodeURIComponent(p.productId)}`} className="text-label flex items-baseline justify-between gap-3 font-normal hover:underline"><span className="truncate">{lt({ fr: p.productName.fr ?? "", ht: p.productName.ht ?? "" })}{p.variantSku ? ` · ${p.variantSku}` : p.variantLabel ? ` · ${lt({ fr: p.variantLabel.fr ?? "", ht: p.variantLabel.ht ?? "" })}` : ""}</span><span className="tabular-nums text-ink-soft">{p.available ?? 0}</span></Link></li>)}</ul>
                )}
              </div>
            ))}
          </div>
          <p className="text-caption border-t border-line px-5 py-3 text-ink-muted">{t("adminDash.activeProducts")} : {overview.activeProducts} · {t("adminDash.newCustomers")} : {overview.newCustomers}</p>
        </section>

          <section aria-labelledby="rc-title" className="rounded-card border border-line bg-surface">
            <h2 id="rc-title" className="text-h3 border-b border-line px-5 py-4">{t("adminDash.recent")}</h2>
            <ul className="divide-y divide-line">
              {recent.items.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/reservations/${r.reference}`} className="flex min-h-14 items-center gap-3 px-5 py-2.5 hover:bg-sand-50">
                    <div className="min-w-0 flex-1"><p className="text-label whitespace-nowrap font-semibold" translate="no">{r.reference}</p><p className="text-caption truncate text-ink-soft">{r.contact.firstName} {r.contact.lastName}</p></div>
                    <ReservationStatusBadge status={lower(r.status)} order={orderInfo(r)} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="space-y-6">
          {pickup && (
          <section aria-labelledby="pk-title" className="rounded-card border border-line bg-surface p-5">
            <h2 id="pk-title" className="text-h3 flex items-center gap-2"><MapPin aria-hidden className="size-4" />{t("adminDash.pickup")}</h2>
            <div className="mt-3"><Alert tone={pickupState === "on" ? "success" : "warning"} live="polite">{t(pickupState === "on" ? "adminDash.pickupOn" : pickupState === "off" ? "adminDash.pickupOff" : "adminDash.pickupNone")}</Alert></div>
            {pickupState === "on" && <p className="text-label mt-3 font-normal text-ink-soft">{pickup.location?.storeName} — {pickup.location?.addressLine}, {pickup.location?.city}</p>}
            <p className="text-caption mt-2 text-ink-muted">{t("adminDash.holdDays", { count: pickup.effectiveHoldPeriodDays ?? pickup.holdPeriodDays ?? 0 })}</p>
            <ButtonLink href="/admin/settings" variant="outline" size="sm" className="mt-4">{t("adminDash.managePickup")}</ButtonLink>
          </section>
          )}

      <section aria-labelledby="launch-title" className="rounded-card border border-line bg-surface p-5">
        <h2 id="launch-title" className="text-h3">{t("adminDash.launchTitle")}</h2>
        <p className="text-caption mt-1 text-ink-soft">{t("adminDash.launchNote")}</p>
        <ul className="mt-3 divide-y divide-line">
          {launch.map((item) => (
            <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              {item.status === "missing" ? <Link href={item.id === "product" ? "/admin/products/new" : "/admin/pickup-settings"} className="text-label inline-flex min-h-9 items-center font-semibold text-brand-700 underline underline-offset-4">{t(`adminDash.launchItem.${item.id}`)}</Link> : <span className="text-label">{t(`adminDash.launchItem.${item.id}`)}</span>}
              <span className={`text-caption font-semibold ${item.status === "ready" ? "text-brand-700" : item.status === "missing" ? "text-warning-fg" : "text-ink-muted"}`}>{t(item.status === "ready" ? "adminDash.launchReady" : item.status === "missing" ? "adminDash.launchMissing" : "adminDash.launchUnknown")}</span>
              {item.id === "policies" && <p className="text-caption basis-full text-ink-soft">{t("adminDash.launchPoliciesReady")}</p>}
            </li>
          ))}
        </ul>
      </section>

        </div>
      </div>

      {/* The period: everything below follows the dates chosen here. */}
      <div className="space-y-6 border-t border-ink pt-6">
      <PeriodFilter from={from} to={to} onChange={(p) => url.set({ from: p.from || undefined, to: p.to || undefined })}>
        <div className="mt-3 flex flex-wrap gap-2">
          {([
            ["presetToday", today, today],
            ["preset7", shift(6), today],
            ["preset30", shift(29), today],
            ["presetMonth", `${today.slice(0, 8)}01`, today],
          ] as const).map(([key, start, end]) => (
            <button key={key} type="button" onClick={() => url.set({ from: start, to: end })} className="text-label min-h-9 rounded-control border border-line-strong bg-surface px-3 font-semibold text-ink hover:border-brand-700">{t(`adminDash.${key}`)}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <RefreshButton onClick={res.reload} loading={res.loading} />
          <p role="status" className="text-caption text-ink-soft">{t("adminDash.periodShown", { from: overview.period.from, to: overview.period.to })} · {t("adminCommon.updatedAt", { time: fmt.dateTime(loadedAt.toISOString()) })}</p>
        </div>
      </PeriodFilter>

        <section aria-labelledby="money-title">
          <h3 id="money-title" className="text-h3">{t("adminDash.money")}</h3>
          <p className="text-caption mt-1 text-ink-soft">{t("adminDash.moneyNote")}</p>
          <ul className="mt-3 grid divide-y divide-line rounded-card border border-line bg-surface sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <li className="p-5">
              <p className="text-label font-semibold">{t("adminDash.received")}</p>
              <div className="mt-3 text-xl"><CurrencyFigures values={overview.paymentsNet} /></div>
              <p className="text-caption mt-3 text-ink-muted">{t("adminDash.receivedNote")}</p>
            </li>
            <li className="p-5">
              <p className="text-label font-semibold">{t("adminDash.collected")}</p>
              <div className="mt-3 text-xl"><CurrencyFigures values={overview.collected} /></div>
              <p className="text-caption mt-3 text-ink-muted">{t("adminDash.collectedNote")}</p>
            </li>
          </ul>
        </section>
        <section aria-labelledby="created-title">
          <h3 id="created-title" className="text-h3">{t("adminDash.createdTitle")}</h3>
          <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-4 xl:grid-cols-8">
            {reservationStatuses.map((s) => (
              <div key={s} className="flex flex-col justify-between gap-1 bg-surface p-3">
                <dt className="text-caption text-ink-soft">{statusName(s)}</dt>
                <dd className="text-figure text-2xl">{overview.reservationsCreated[s.toUpperCase()] ?? 0}</dd>
              </div>
            ))}
            {reservationStatuses.length % 8 !== 0 && <div aria-hidden className="bg-surface" />}
          </dl>
        </section>
      <section aria-labelledby="charts-title" className="rounded-card border border-line bg-surface">
        <h2 id="charts-title" className="text-h3 border-b border-line px-5 py-4">{t("adminDash.chartReservations")}</h2>
        <div className="grid divide-y divide-line lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <ReservationTrend sales={sales} />
          <RevenueTrend sales={sales} />
        </div>
        <div className="border-t border-line">
          <h3 className="text-label px-5 pt-4 font-semibold">{t("adminDash.chartStatus")}</h3>
          <StatusDonut report={reservationReport} />
        </div>
      </section>

      <section aria-labelledby="top-title" className="rounded-card border border-line bg-surface">
        <div className="border-b border-line px-5 py-4"><h2 id="top-title" className="text-h3">{t("adminDash.topProducts")}</h2><p className="text-caption mt-1 text-ink-muted">{t("adminDash.topProductsNote")}</p></div>
        {top.rows.length === 0 ? <p className="text-label px-5 py-8 text-center font-normal text-ink-soft">{t("adminDash.topEmpty")}</p> : (
          <div tabIndex={0} className="overflow-x-auto">
            <table className="text-label w-full min-w-[32rem] text-left font-normal">
              <thead className="text-caption text-ink-muted"><tr><th scope="col" className="px-5 py-2 font-medium">{t("adminDash.productName")}</th><th scope="col" className="px-3 py-2 font-medium">{t("adminDash.productsCurrency")}</th><th scope="col" className="px-3 py-2 text-right font-medium">{t("adminDash.productQty")}</th><th scope="col" className="px-5 py-2 text-right font-medium">{t("adminDash.productRevenue")}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {top.rows.map((r) => (
                  <tr key={`${r.productId}-${r.currency}`}><th scope="row" className="px-5 py-2.5 font-normal"><Link href={`/admin/products/${r.productId}`} className="hover:underline">{r.name}</Link> <span className="text-caption text-ink-muted">{r.sku}</span></th><td className="px-3 py-2.5">{r.currency}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.quantity}</td><td className="text-price px-5 py-2.5 text-right">{money(r.revenue, r.currency)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      </div>
    </div>
  );
}

/** The administration home, by role (D14): Owner and Manager see the full dashboard; counter staff, who have no financial reports, see the work queue and the stock alerts. */
export function Dashboard() {
  const { can } = useAdminSession();
  return can("REPORTS_VIEW") ? <FullDashboard canSettings={can("SETTINGS_MANAGE")} /> : <CounterDashboard />;
}

function CounterDashboard() {
  const t = useT();
  const fmt = useFormat();
  const money = useMoneyText();
  const { role } = useAdminSession();
  const res = useAdminResource("dashboard:counter", async (signal) => {
    const [pending, ready, recent, low, out] = await Promise.all([
      listReservations({ status: "PENDING_REVIEW", sort: "OLDEST", size: 10 }, { signal }),
      listReservations({ status: "READY_FOR_PICKUP", sort: "OLDEST", size: 20 }, { signal }),
      listReservations({ size: 5 }, { signal }),
      listInventory({ state: "LOW", size: 5 }, { signal }),
      listInventory({ state: "OUT", size: 5 }, { signal }),
    ]);
    return { pending, ready, recent, low, out };
  });
  if (res.error != null && !res.data) return <AdminErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <div role="status" aria-label={t("adminCommon.loading")}><Skeleton className="h-24 w-full" /><Skeleton className="mt-4 h-64 w-full" /></div>;
  const { pending, ready, recent, low, out } = res.data;
  const awaiting = ready.items.filter((r) => r.paymentStatus !== "PAID");
  const row = (r: (typeof pending.items)[number], extra: string) => (
    <li key={r.id}>
      <Link href={`/admin/reservations/${r.reference}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-sand-50">
        <div className="min-w-0 flex-1"><p className="text-label font-semibold" translate="no">{r.reference}</p><p className="text-caption text-ink-soft">{r.contact.firstName} {r.contact.lastName} · {fmt.dateTime(r.createdAt)}</p></div>
        <p className="text-caption text-right text-ink">{extra}</p>
      </Link>
    </li>
  );
  return (
    <div className="space-y-6" aria-busy={res.loading}>
      {res.error != null && <AdminErrorState error={res.error} onRetry={res.reload} />}
      <NotificationsAlert />
      <div>
        <h2 className="text-h3">{t("adminRole.counterTitle")}</h2>
        <p className="text-caption mt-1 text-ink-soft">{t("adminRole.counterNote")}{role ? ` ${t("adminRole.yourRole", { role: t(`adminRole.role.${role as "OWNER" | "ADMIN" | "MANAGER" | "STAFF"}`) })}` : ""}</p>
        <div className="mt-3"><RefreshButton onClick={res.reload} loading={res.loading} /></div>
      </div>
      <FulfillmentQueues />
      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="c-pending" className="rounded-card border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 id="c-pending" className="text-h3">{t("adminDash.needsAttention")} <Badge tone="warning" className="ml-1">{pending.totalItems}</Badge></h2>
            <Link href="/admin/reservations?status=PENDING_REVIEW" className="text-label font-semibold text-brand-700 hover:underline">{t("adminDash.viewAll")}</Link>
          </div>
          {pending.items.length === 0 ? <p className="text-label px-5 py-8 text-center font-normal text-ink-soft">{t("adminDash.needsAttentionEmpty")}</p> : <ul className="divide-y divide-line">{pending.items.map((r) => row(r, r.balances.map((b) => money(b.total, b.currency)).join(" · ")))}</ul>}
        </section>
        <section aria-labelledby="c-await" className="rounded-card border border-line bg-surface">
          <div className="border-b border-line px-5 py-4"><h2 id="c-await" className="text-h3">{t("adminDash.awaitingPayment")}</h2><p className="text-caption mt-1 text-ink-muted">{t("adminDash.awaitingPaymentNote")}</p></div>
          {awaiting.length === 0 ? <p className="text-label px-5 py-8 text-center font-normal text-ink-soft">{t("adminDash.awaitingEmpty")}</p> : <ul className="divide-y divide-line">{awaiting.slice(0, 8).map((r) => row(r, r.balances.filter((b) => b.due !== "0.00").map((b) => money(b.due, b.currency)).join(" · ") || "—"))}</ul>}
        </section>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="c-stock" className="rounded-card border border-line bg-surface p-5">
          <div className="flex items-center justify-between"><h2 id="c-stock" className="text-h3">{t("adminDash.stock")}</h2><Link href="/admin/inventory" className="text-label font-semibold text-brand-700 hover:underline">{t("adminDash.viewAll")}</Link></div>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {([["out", out, "danger", t("adminDash.stockOut")], ["low", low, "warning", t("adminDash.stockLow")]] as const).map(([k, list, tone, title]) => (
              <div key={k}>
                <p className="text-label flex items-center gap-2 font-semibold">{title} <Badge tone={tone}>{list.totalItems}</Badge></p>
                {list.items.length === 0 ? <p className="text-caption mt-2 text-ink-soft">—</p> : <ul className="mt-2 space-y-1.5">{list.items.map((p) => <li key={p.id}><Link href={`/admin/inventory?productId=${encodeURIComponent(p.productId)}`} className="text-label font-normal hover:underline" translate="no">{p.productSku}</Link></li>)}</ul>}
              </div>
            ))}
          </div>
        </section>
        <section aria-labelledby="c-recent" className="rounded-card border border-line bg-surface">
          <h2 id="c-recent" className="text-h3 border-b border-line px-5 py-4">{t("adminDash.recent")}</h2>
          <ul className="divide-y divide-line">
            {recent.items.map((r) => (
              <li key={r.id}>
                <Link href={`/admin/reservations/${r.reference}`} className="flex min-h-14 items-center gap-3 px-5 py-2.5 hover:bg-sand-50">
                  <div className="min-w-0 flex-1"><p className="text-label whitespace-nowrap font-semibold" translate="no">{r.reference}</p><p className="text-caption truncate text-ink-soft">{r.contact.firstName} {r.contact.lastName}</p></div>
                  <ReservationStatusBadge status={lower(r.status)} order={orderInfo(r)} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
