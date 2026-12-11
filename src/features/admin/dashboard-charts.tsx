
import { useStatusName } from "./order-labels";
import { useT } from "@/i18n/provider";
import type { ReservationsReport, SalesReport } from "@/lib/api/admin/dto";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { useMoneyText } from "./common";

const COLORS = ["brand-700", "accent-600", "brand-600", "ochre-800", "info-fg", "danger-fg", "success-fg"].map((token) => `var(--color-${token})`);

/** An empty chart still says which chart it is. */
function Empty({ title }: { title: string }) {
  const t = useT();
  return (
    <div className="px-5 py-6">
      <p className="text-label font-semibold">{title}</p>
      <p className="text-label mt-2 font-normal text-ink-soft">{t("adminDash.chartEmpty")}</p>
    </div>
  );
}

/** Reservation counts over the period. One point per bucket the reporting API returned. */
export function ReservationTrend({ sales }: { sales: SalesReport | null }) {
  const t = useT();
  const points = sales?.buckets ?? [];
  const max = Math.max(1, ...points.map((b) => b.reservations));
  const width = 640;
  const height = 180;
  const pad = 16;
  if (!points.length || points.every((b) => b.reservations === 0)) {
    return <Empty title={t("adminDash.chartReservations")} />;
  }
  const step = points.length === 1 ? 0 : (width - pad * 2) / (points.length - 1);
  const coords = points.map((b, i) => {
    const x = pad + i * step;
    const y = height - pad - (b.reservations / max) * (height - pad * 2);
    return { x, y, label: b.start, value: b.reservations };
  });
  const d = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  return (
    <figure className="px-3 py-4">
      <figcaption className="text-label px-2 font-semibold">{t("adminDash.chartReservations")}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" className="mt-2 h-44 w-full" aria-label={t("adminDash.chartReservations")}>
        <path d={d} fill="none" stroke="var(--color-brand-700)" strokeWidth="2.5" />
        {coords.map((c) => (
          <g key={c.label}>
            <circle cx={c.x} cy={c.y} r="3.5" fill="var(--color-brand-700)"><title>{`${c.label}: ${c.value}`}</title></circle>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** Collected value per day, one series per currency. Currencies are never added together. */
export function RevenueTrend({ sales }: { sales: SalesReport | null }) {
  const t = useT();
  const money = useMoneyText();
  const points = sales?.buckets ?? [];
  const series = SUPPORTED_CURRENCIES.map((currency) => ({
    currency,
    values: points.map((b) => Number(b.collected[currency] ?? "0")),
  })).filter((s) => s.values.some((n) => n > 0));
  if (!series.length) return <Empty title={t("adminDash.chartRevenue")} />;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const width = 640;
  const height = 180;
  const pad = 16;
  const step = points.length === 1 ? 0 : (width - pad * 2) / (points.length - 1);
  return (
    <figure className="px-3 py-4">
      <figcaption className="text-label flex flex-wrap items-center gap-3 px-2 font-semibold">
        {t("adminDash.chartRevenue")}
        {series.map((s, i) => <span key={s.currency} className="text-caption font-medium" style={{ color: COLORS[i % COLORS.length] }}>{s.currency}</span>)}
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" className="mt-2 h-44 w-full" aria-label={t("adminDash.chartRevenue")}>
        {series.map((s, si) => {
          const d = s.values.map((value, i) => {
            const x = pad + i * step;
            const y = height - pad - (value / max) * (height - pad * 2);
            return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
          }).join(" ");
          return <path key={s.currency} d={d} fill="none" stroke={COLORS[si % COLORS.length]} strokeWidth="2.5"><title>{s.currency}</title></path>;
        })}
      </svg>
      <ul className="text-caption mt-1 space-y-1 px-2 text-ink-soft">
        {series.map((s) => <li key={s.currency}>{s.currency} · {sales?.totals[s.currency] !== undefined ? money(sales.totals[s.currency], s.currency) : "—"}</li>)}
      </ul>
    </figure>
  );
}

/** Status mix for reservations created in the period. */
export function StatusDonut({ report }: { report: ReservationsReport | null }) {
  const t = useT();
  const statusName = useStatusName();
  const entries = Object.entries(report?.byStatus ?? {}).filter(([, n]) => n > 0);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (!total) return <p className="text-label px-5 py-6 font-normal text-ink-soft">{t("adminDash.chartEmpty")}</p>;
  let cursor = 0;
  const slices = entries.map(([status, count], i) => {
    const start = cursor;
    cursor += count / total;
    return { status, count, label: statusName(status.toLowerCase() as "confirmed"), start, end: cursor, color: COLORS[i % COLORS.length] };
  });
  const arc = (start: number, end: number) => {
    const a0 = start * Math.PI * 2 - Math.PI / 2;
    const a1 = end * Math.PI * 2 - Math.PI / 2;
    const large = end - start > 0.5 ? 1 : 0;
    const r = 42;
    const x0 = 60 + r * Math.cos(a0);
    const y0 = 60 + r * Math.sin(a0);
    const x1 = 60 + r * Math.cos(a1);
    const y1 = 60 + r * Math.sin(a1);
    return `M60,60 L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z`;
  };
  return (
    <figure className="flex flex-col items-center gap-4 px-5 py-4 sm:max-w-md sm:flex-row">
      <figcaption className="sr-only">{t("adminDash.chartStatus")}</figcaption>
      <svg viewBox="0 0 120 120" className="size-36 shrink-0" role="img" aria-label={t("adminDash.chartStatus")}>
        {/* one status only: an arc from a point back to itself draws nothing, so the full ring is a circle */}
        {slices.map((s) => slices.length === 1
          ? <circle key={s.status} cx="60" cy="60" r="42" fill={s.color}><title>{`${s.label}: ${s.count}`}</title></circle>
          : <path key={s.status} d={arc(s.start, s.end)} fill={s.color}><title>{`${s.label}: ${s.count}`}</title></path>)}
        <circle cx="60" cy="60" r="24" className="fill-surface" />
      </svg>
      <ul className="text-label min-w-0 flex-1 space-y-1 font-normal">
        {slices.map((s) => (
          <li key={s.status} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2"><span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />{s.label}</span>
            <span className="tabular-nums">{s.count}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
