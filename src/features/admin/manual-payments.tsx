
import { Search } from "lucide-react";
import { AdminErrorState } from "@/components/ui/admin-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useFormat } from "@/i18n/format";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { listManualPayments, manualAwaitingCount } from "@/lib/api/admin/manual-payments";
import { useAdminResource } from "@/lib/api/admin/hooks";
import { RefreshButton, useMoneyText, useUrlState } from "./common";

const field = "text-label min-h-11 rounded-control border border-line-strong bg-surface px-3";
const STATUSES = ["AWAITING_PAYMENT", "RECEIPT_SUBMITTED", "UNDER_REVIEW", "RESUBMISSION_REQUIRED", "CONFIRMED", "REJECTED", "CANCELLED"] as const;

/** The queue of MonCash / NatCash payments waiting for a staff decision. */
export function ManualPaymentsQueue() {
  const t = useT();
  const fmt = useFormat();
  const money = useMoneyText();
  const url = useUrlState("/admin/manual-payments");
  const status = url.get("status");
  const method = url.get("method");
  const q = url.get("q");
  const page = Math.max(0, Number(url.get("page")) || 0);
  const res = useAdminResource(`manual-queue:${status}:${method}:${q}:${page}`, (signal) => listManualPayments({ status: status || undefined, method: method || undefined, q: q || undefined, page, size: 20 }, { signal }));
  const count = useAdminResource("manual-awaiting", (signal) => manualAwaitingCount({ signal }));
  const hasFilters = !!(status || method || q);
  return (
    <div className="space-y-4">
      <p className="text-label font-normal text-ink-soft">{t("admin.manualPay.queueIntro", { count: count.data?.awaitingDecision ?? 0 })}</p>
      <form onSubmit={(e) => { e.preventDefault(); url.set({ q: (new FormData(e.currentTarget).get("q") as string) || undefined, page: undefined }); }} className="grid gap-3 border-b border-line pb-4 sm:grid-cols-2 xl:grid-cols-4">
        <div><label htmlFor="mq" className="text-caption mb-1 block text-ink-muted">{t("admin.manualPay.filterReference")}</label><input id="mq" name="q" defaultValue={q} className={`${field} w-full`} /></div>
        <div><label htmlFor="mm" className="text-caption mb-1 block text-ink-muted">{t("admin.manualPay.filterMethod")}</label><select id="mm" value={method} onChange={(e) => url.set({ method: e.target.value || undefined, page: undefined })} className={`${field} w-full`}><option value="">{t("admin.manualPay.allMethods")}</option><option value="MONCASH">{t("admin.manualPay.method.MONCASH")}</option><option value="NATCASH">{t("admin.manualPay.method.NATCASH")}</option></select></div>
        <div><label htmlFor="ms" className="text-caption mb-1 block text-ink-muted">{t("admin.manualPay.filterStatus")}</label><select id="ms" value={status} onChange={(e) => url.set({ status: e.target.value || undefined, page: undefined })} className={`${field} w-full`}><option value="">{t("admin.list.allStatuses")}</option><option value="RECEIPT_SUBMITTED,UNDER_REVIEW">{t("admin.manualPay.needsReview")}</option>{STATUSES.map((s) => <option key={s} value={s}>{t(`admin.manualPay.status.${s}`)}</option>)}</select></div>
        <div className="flex min-w-0 flex-wrap items-end gap-2"><Button type="submit" variant="outline">{t("admin.manualPay.search")}</Button><RefreshButton onClick={res.reload} loading={res.loading} /></div>
      </form>
      {res.error != null && !res.data ? <AdminErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <Skeleton className="h-64 w-full" /> : (
        <>
          <p role="status" className="text-label font-normal text-ink-soft">{t("admin.manualPay.count", { count: res.data.totalItems })}{hasFilters && <Button variant="ghost" size="sm" className="ml-2" onClick={url.clear}>{t("adminCommon.clearFilters")}</Button>}</p>
          {res.data.items.length === 0 ? (
            <div className="rounded-card border border-line bg-surface"><EmptyState icon={<Search aria-hidden />} title={t("admin.manualPay.emptyTitle")} description={hasFilters ? t("admin.manualPay.emptyFiltered") : t("admin.manualPay.emptyText")} /></div>
          ) : (
            <div tabIndex={0} className="overflow-x-auto rounded-card border border-line bg-surface">
              <table className="w-full min-w-[46rem] text-left">
                <caption className="sr-only">{t("admin.manualPay.queueTitle")}</caption>
                <thead className="text-caption border-b border-ink text-ink-soft"><tr>
                  <th scope="col" className="px-3 py-2.5 font-semibold">{t("admin.manualPay.colReference")}</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">{t("admin.manualPay.colCustomer")}</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">{t("admin.manualPay.colMethod")}</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">{t("admin.manualPay.colStatus")}</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">{t("admin.manualPay.colAmount")}</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">{t("admin.manualPay.colUpdated")}</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {res.data.items.map((item) => (
                    <tr key={item.id} className="text-label font-normal hover:bg-sand-50">
                      <th scope="row" className="px-3 py-3 text-left font-semibold"><Link href={`/admin/manual-payments/${item.id}`} className="hover:underline" translate="no">{item.reference}</Link></th>
                      <td className="px-3 py-3">{item.customerName}</td>
                      <td className="px-3 py-3">{t(`admin.manualPay.method.${item.method}`)}</td>
                      <td className="px-3 py-3"><Badge tone={item.status === "CONFIRMED" ? "success" : item.status === "REJECTED" ? "danger" : "warning"}>{t(`admin.manualPay.status.${item.status as typeof STATUSES[number]}`)}</Badge></td>
                      <td className="px-3 py-3 text-right tabular-nums">{money(item.amount, item.currency)}</td>
                      <td className="px-3 py-3 text-ink-soft">{fmt.dateTime(item.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {res.data.totalPages > 1 && (
            <nav className="flex items-center justify-between gap-3" aria-label={t("admin.list.pagination")}>
              <Button variant="outline" size="sm" disabled={page <= 0} onClick={() => url.set({ page: String(page - 1) }, true)}>{t("adminCommon.previous")}</Button>
              <span className="text-label font-normal text-ink-soft">{t("adminCommon.page", { page: page + 1, count: res.data.totalPages })}</span>
              <Button variant="outline" size="sm" disabled={page + 1 >= res.data.totalPages} onClick={() => url.set({ page: String(page + 1) }, true)}>{t("adminCommon.next")}</Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
