import { ChevronRight, MapPinned, Plus, Truck } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { ActionError, AdminErrorState } from "@/components/ui/admin-error";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import type { AdminZone, AdminZones, ZoneStatusDto } from "@/lib/api/admin/dto";
import { listDeliveryZones, saveCheckoutSettings } from "@/lib/api/admin/endpoints";
import { useAction, useAdminResource } from "@/lib/api/admin/hooks";
import { announceAdminChange } from "@/lib/api/admin/signals";
import { dayRange } from "@/lib/delivery/places";
import { departmentNames, isDepartment, weekdays } from "@/lib/delivery/types";
import { useAdminSession } from "./admin-identity";
import { useCheckoutSettings } from "./checkout-settings";
import { RefreshButton, useMoneyText } from "./common";

export const zoneTone: Record<ZoneStatusDto, Tone> = { ACTIVE: "success", PAUSED: "warning", INACTIVE: "neutral" };
const SHOWN_AREAS = 4;

/** "Delmas 33, Delmas, Ouest" — or the whole department, said in words. */
export function useAreaText() {
  const t = useT();
  return (a: { department: string; commune: string | null; locality: string | null }) => {
    const department = isDepartment(a.department) ? departmentNames[a.department] : a.department;
    return a.commune ? [a.locality, a.commune, department].filter(Boolean).join(", ") : t("adminDelivery.list.wholeDepartment", { department });
  };
}

/** The delivery overview: whether the service is open, and every zone with what it covers, costs and still has to deliver. */
export function DeliveryZones() {
  const t = useT();
  const { can } = useAdminSession();
  const manage = can("SETTINGS_MANAGE");
  const res = useAdminResource("delivery-zones", (signal) => listDeliveryZones({ signal }));
  if (res.error != null && !res.data) return <AdminErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <div role="status" aria-label={t("adminCommon.loading")}><Skeleton className="h-28 w-full" /><Skeleton className="mt-4 h-64 w-full" /></div>;
  const { zones } = res.data;

  return (
    <div className="space-y-8" aria-busy={res.loading}>
      {res.error != null && <AdminErrorState error={res.error} onRetry={res.reload} />}
      <Service data={res.data} manage={manage} onChanged={res.reload} />
      <section aria-labelledby="zones-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="zones-title" className="text-h3">{t("adminDelivery.list.title")}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <RefreshButton onClick={res.reload} loading={res.loading} />
            {manage && <ButtonLink href="/admin/delivery/new"><Plus aria-hidden className="size-4" />{t("adminDelivery.newZone")}</ButtonLink>}
          </div>
        </div>
        {zones.length === 0 ? (
          <div className="rounded-card border border-line bg-surface"><EmptyState icon={<MapPinned aria-hidden />} title={t("adminDelivery.list.emptyTitle")} description={t("adminDelivery.list.emptyText")} /></div>
        ) : (
          <ul className="space-y-3">{zones.map((z) => <ZoneRow key={z.id} zone={z} />)}</ul>
        )}
      </section>
    </div>
  );
}

function ZoneRow({ zone }: { zone: AdminZone }) {
  const t = useT();
  const money = useMoneyText();
  const area = useAreaText();
  const range = dayRange(zone.minDays ?? undefined, zone.maxDays ?? undefined);
  const hidden = zone.areas.length - SHOWN_AREAS;
  const term = "text-caption text-ink-muted";
  return (
    <li className="rounded-card border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="text-h3 min-w-0 break-words">{zone.name}</h3>
        <Badge tone={zoneTone[zone.status]}>{t(`adminDelivery.zoneStatus.${zone.status}`)}</Badge>
        {zone.openOrders > 0 && <Link href={`/admin/reservations?zoneId=${zone.id}`} className="text-label inline-flex min-h-9 items-center font-semibold text-brand-700 underline underline-offset-4">{t("adminDelivery.list.openOrders", { count: zone.openOrders })}</Link>}
        <Link href={`/admin/delivery/${zone.id}`} aria-label={t("adminDelivery.list.open", { name: zone.name })} className="text-label ml-auto inline-flex min-h-11 items-center gap-1 font-semibold text-brand-700 hover:underline">{t("adminRes.open")}<ChevronRight aria-hidden className="size-4" /></Link>
      </div>
      <dl className="text-label mt-3 grid gap-4 border-t border-line pt-3 font-normal sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
        <div><dt className={term}>{t("adminDelivery.list.areas")}</dt><dd><ul>{zone.areas.slice(0, SHOWN_AREAS).map((a, i) => <li key={i}>{area(a)}</li>)}</ul>{hidden > 0 && <p className="text-caption text-ink-muted">{t("adminDelivery.list.more", { count: hidden })}</p>}</dd></div>
        <div><dt className={term}>{t("adminDelivery.list.fees")}</dt><dd><ul>{zone.rates.map((r) => <li key={r.currency}><span className="text-price font-semibold">{money(r.fee, r.currency)}</span>{r.minimumOrder ? <span className="text-caption text-ink-soft"> · {t("adminDelivery.list.minimum", { amount: money(r.minimumOrder, r.currency) })}</span> : null}</li>)}</ul></dd></div>
        <div><dt className={term}>{t("adminDelivery.list.delay")}</dt><dd>{range ? t("adminDelivery.list.dayCount", { days: range }) : t("adminDelivery.list.noDelay")}</dd></div>
        <div><dt className={term}>{t("adminDelivery.list.days")}</dt><dd>{zone.deliveryDays.length ? weekdays.filter((d) => zone.deliveryDays.includes(d)).map((d) => t(`delivery.weekday.${d}`)).join(", ") : t("adminDelivery.list.anyDay")}</dd></div>
      </dl>
    </li>
  );
}

/** The global switch. Turning it off asks first; the server keeps every order already placed. */
function Service({ data, manage, onChanged }: { data: AdminZones; manage: boolean; onChanged: () => void }) {
  const t = useT();
  const toast = useToast();
  const save = useAction();
  const settings = useCheckoutSettings(manage);
  const [confirm, setConfirm] = useState(false);
  const on = data.deliveryEnabled;

  const toggle = async () => {
    const current = settings.data;
    if (!current) return;
    const result = await save.run(() => saveCheckoutSettings({ deliveryEnabled: !on, cashAtPickup: current.cashAtPickup, cashOnDelivery: current.cashOnDelivery, cardPayments: current.cardPayments, version: current.version }));
    setConfirm(false);
    if (!result.ok) return;
    toast.show({ tone: "success", message: t("adminDelivery.service.saved") });
    announceAdminChange();
    settings.reload();
    onChanged();
  };

  return (
    <section aria-labelledby="service-title" className="rounded-card border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="service-title" className="text-h3 flex flex-wrap items-center gap-2"><Truck aria-hidden className="size-5" />{t("adminDelivery.service.title")}<Badge tone={on ? "success" : "neutral"}>{t(on ? "adminDelivery.service.on" : "adminDelivery.service.off")}</Badge></h2>
          <p className="text-label mt-1.5 max-w-2xl font-normal text-ink-soft">{t(on ? "adminDelivery.service.onText" : "adminDelivery.service.offText")}</p>
        </div>
        {manage && <Button variant={on ? "outline" : "primary"} disabled={!settings.data} loading={save.pending && !confirm} onClick={() => (on ? setConfirm(true) : void toggle())}>{t(on ? "adminDelivery.service.turnOff" : "adminDelivery.service.turnOn")}</Button>}
      </div>
      {on && !data.zones.some((z) => z.status === "ACTIVE") && <Alert tone="warning" className="mt-3">{t("adminDelivery.service.noActive")}</Alert>}
      <div className="mt-3 empty:mt-0"><ActionError error={save.error} onReload={() => { settings.reload(); onChanged(); }} /></div>
      {manage && (
        <p className="mt-3 flex flex-wrap gap-x-6">
          <Link href="/admin/pickup-settings" className="text-label inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">{t("adminDelivery.service.pickupLink")}</Link>
          <Link href="/admin/settings#payment-methods" className="text-label inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">{t("adminDelivery.service.paymentLink")}</Link>
        </p>
      )}
      <Drawer open={confirm} onClose={() => setConfirm(false)} title={t("adminDelivery.service.turnOffTitle")} side="center"
        footer={<div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => setConfirm(false)} disabled={save.pending}>{t("adminCommon.cancel")}</Button><Button variant="danger" loading={save.pending} onClick={() => void toggle()}>{t("adminDelivery.service.turnOff")}</Button></div>}>
        <p className="text-label font-normal text-ink-soft">{t("adminDelivery.service.turnOffText")}</p>
      </Drawer>
    </section>
  );
}
