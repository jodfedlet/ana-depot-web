
import { useCallback, useEffect, useState } from "react";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useFormat } from "@/i18n/format";
import { ApiErrorState } from "@/components/ui/api-error";
import { acknowledgeAlert, acknowledgeAllAlerts, alertHref, alertsCount, listAlerts, type StaffAlertDto } from "@/lib/api/admin/alerts";
import { useAction, useAdminResource } from "@/lib/api/admin/hooks";
import { announceAdminChange } from "@/lib/api/admin/signals";

const POLL_MS = 60_000;
const EVENT = "ana:admin-changed";

/**
 * The team's in-app notifications: how many are still open and the newest ones, read from the API (which filters by the caller's permissions). `count` is null while unknown
 * (loading or failed): no badge is drawn rather than an invented zero. Written by the backend in the same transaction as the business fact, so nothing is announced that did not happen.
 */
export function useStaffAlerts() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(EVENT, bump);
    const id = window.setInterval(() => { if (document.visibilityState === "visible") bump(); }, POLL_MS); // a hidden tab does not poll; it refreshes when it becomes visible (below)
    const visible = () => { if (document.visibilityState === "visible") bump(); };
    document.addEventListener("visibilitychange", visible);
    return () => { window.removeEventListener(EVENT, bump); window.clearInterval(id); document.removeEventListener("visibilitychange", visible); };
  }, []);
  const res = useAdminResource(`staff-alerts:${tick}`, async (signal) => {
    const [count, page] = await Promise.all([alertsCount({ signal }), listAlerts({ onlyOpen: true, size: 8 }, { signal })]);
    return { count: count.open, items: page.items };
  });
  const action = useAction();
  const { run } = action;
  const acknowledge = useCallback(async (id: string) => { if ((await run(() => acknowledgeAlert(id))).ok) announceAdminChange(); }, [run]);
  const acknowledgeAll = useCallback(async () => { if ((await run(() => acknowledgeAllAlerts())).ok) announceAdminChange(); }, [run]);
  return { count: res.data?.count ?? null, items: res.data?.items ?? [], loading: res.loading, error: res.error, reload: res.reload, acknowledge, acknowledgeAll, pending: action.pending, actionError: action.error };
}
export type StaffAlerts = ReturnType<typeof useStaffAlerts>;

export function StaffAlertsPanel({ alerts }: { alerts: StaffAlerts }) {
  const t = useT();
  const format = useFormat();
  const { count, items, error } = alerts;
  return (
    <div>
      <p className="text-label px-2 py-1.5 font-semibold">{t("adminAlerts.title")}</p>
      {error != null && count === null && <ApiErrorState className="py-3" error={error} onRetry={alerts.reload} />}
      {error == null && count === null && <p role="status" className="text-label px-2 py-2 font-normal text-ink-soft">{t("common.loading")}</p>}
      {count === 0 && <p className="text-label px-2 py-2 font-normal text-ink-soft">{t("adminAlerts.none")}</p>}
      {count !== null && count > 0 && (
        <>
          <p role="status" className="text-label px-2 py-1 font-normal text-ink-soft">{t("adminAlerts.open", { count })}</p>
          <ul>
            {items.map((a) => <AlertRow key={a.id} alert={a} busy={alerts.pending} onAcknowledge={() => alerts.acknowledge(a.id)} when={format.dateTime(a.createdAt)} />)}
          </ul>
          <button type="button" disabled={alerts.pending} onClick={() => void alerts.acknowledgeAll()} className="text-label flex min-h-11 w-full items-center rounded-control px-2 text-left font-semibold text-brand-700 hover:bg-sand-50 disabled:opacity-50">{t("adminAlerts.acknowledgeAll")}</button>
        </>
      )}
      {alerts.actionError != null && <p role="alert" className="text-caption px-2 py-1 font-medium text-danger-fg">{t("adminAlerts.actionFailed")}</p>}
    </div>
  );
}

function AlertRow({ alert, busy, onAcknowledge, when }: { alert: StaffAlertDto; busy: boolean; onAcknowledge: () => void; when: string }) {
  const t = useT();
  const href = alertHref(alert);
  const text = t(`adminAlerts.type.${alert.type}`, { reference: alert.reference ?? "" });
  return (
    <li className="flex items-start gap-1 rounded-control hover:bg-sand-50">
      {href ? (
        <Link href={href} className="text-label min-h-11 flex-1 px-2 py-2 font-normal"><span className="block font-semibold">{text}</span><span className="text-caption text-ink-soft">{when}</span></Link>
      ) : (
        <span className="text-label min-h-11 flex-1 px-2 py-2 font-normal"><span className="block font-semibold">{text}</span><span className="text-caption text-ink-soft">{when}</span></span>
      )}
      <button type="button" disabled={busy} onClick={onAcknowledge} className="text-caption min-h-11 shrink-0 px-2 font-semibold text-brand-700 underline underline-offset-2 disabled:opacity-50" aria-label={t("adminAlerts.acknowledgeOne", { reference: alert.reference ?? "" })}>{t("adminAlerts.acknowledge")}</button>
    </li>
  );
}
