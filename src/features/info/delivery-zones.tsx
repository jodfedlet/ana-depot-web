import { Alert } from "@/components/ui/alert";
import { ApiErrorState } from "@/components/ui/api-error";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/states";
import { useLText, useLocale, useT } from "@/i18n/provider";
import { useDeliveryInfo } from "@/lib/api/delivery-hooks";
import { dayRange } from "@/lib/delivery/places";
import { departmentNames, type CoverageArea, type DeliveryZoneView } from "@/lib/delivery/types";
import { formatMoney } from "@/lib/money";

/** /info/delivery — the store's zones, fees, minimums and estimates exactly as the API gives them. */
export function DeliveryZones() {
  const t = useT();
  const { info, loading, error, reload } = useDeliveryInfo();
  // A paused zone is not offered, so it is not listed (as on the home page); an address in it gets the server's own answer at checkout.
  const zones = info?.enabled ? info.zones.filter((z) => !z.paused) : [];
  if (error != null) return <div className="mt-6"><ApiErrorState error={error} onRetry={reload} /></div>;
  if (loading && !info) return <div className="mt-6" role="status" aria-label={t("common.loading")}><Skeleton className="h-48 w-full" /></div>;
  if (zones.length === 0) {
    return (
      <div className="mt-6 space-y-4">
        <Alert tone="info">{t("delivery.none")}</Alert>
        <ButtonLink href="/info/pickup" variant="outline">{t("info.pickup")}</ButtonLink>
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-6">
      <p className="text-body text-ink-soft">{t("delivery.intro")}</p>
      <ul className="space-y-4">{zones.map((z) => <Zone key={z.name} zone={z} />)}</ul>
      <p className="text-label font-normal text-ink-soft">{t("delivery.outside")}</p>
      <ButtonLink href="/products">{t("home.hero.primary")}</ButtonLink>
    </div>
  );
}

const place = (a: CoverageArea) => [a.locality, a.commune, departmentNames[a.department]].filter(Boolean).join(", ");

function Zone({ zone }: { zone: DeliveryZoneView }) {
  const t = useT();
  const lt = useLText();
  const locale = useLocale();
  const days = dayRange(zone.minDays, zone.maxDays);
  const notes = lt(zone.notes);
  return (
    <li className="rounded-card border border-line bg-surface p-5">
      <h2 className="text-h3">{zone.name}</h2>
      <p className="text-label mt-2 font-normal text-ink-soft">{zone.areas.map(place).join(" · ")}</p>
      <dl className="text-label mt-3 grid gap-x-6 gap-y-1 font-normal sm:grid-cols-[auto_1fr]">
        {zone.rates.map((r) => (
          <div key={r.currency} className="contents">
            <dt className="text-ink-soft">{t("delivery.fee", { currency: r.currency })}</dt>
            <dd><span className="text-price">{formatMoney(r.fee, locale)}</span>{r.minimumOrder && <span className="text-ink-soft"> · {t("delivery.minimum", { amount: formatMoney(r.minimumOrder, locale) })}</span>}</dd>
          </div>
        ))}
        {days && <><dt className="text-ink-soft">{t("delivery.estimate")}</dt><dd>{t("delivery.days", { days })}</dd></>}
        {zone.deliveryDays.length > 0 && <><dt className="text-ink-soft">{t("delivery.schedule")}</dt><dd>{zone.deliveryDays.map((d) => t(`delivery.weekday.${d}`)).join(", ")}</dd></>}
      </dl>
      {notes && <p className="text-label mt-3 whitespace-pre-line border-t border-line pt-3 font-normal text-ink-soft">{notes}</p>}
    </li>
  );
}
