import { Store, Truck } from "lucide-react";
import { useId } from "react";
import { Alert } from "@/components/ui/alert";
import { ApiErrorState } from "@/components/ui/api-error";
import { Button } from "@/components/ui/button";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { Link } from "@/components/navigation/link";
import { useLocale, useT } from "@/i18n/provider";
import { dayRange, placeSuggestions } from "@/lib/delivery/places";
import { departmentNames, departments, isDepartment, type CheckoutQuote, type Department, type DeliveryZoneView } from "@/lib/delivery/types";
import { formatMoney } from "@/lib/money";

export interface AddressDraft { department: Department | ""; commune: string; locality: string; street: string; directions: string }
export const emptyAddress: AddressDraft = { department: "", commune: "", locality: "", street: "", directions: "" };
export type AddressErrors = Partial<Record<"department" | "commune" | "street", string>>;

export function DeliveryForm({ address, errors, onChange, zones }: { address: AddressDraft; errors: AddressErrors; onChange: (patch: Partial<AddressDraft>) => void; zones: DeliveryZoneView[] }) {
  const t = useT();
  const communes = useId();
  const localities = useId();
  const suggest = placeSuggestions(zones, address.department, address.commune);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField label={t("reserve.fulfillment.department")} value={address.department} error={errors.department} autoComplete="address-level1"
        onChange={(e) => onChange({ department: isDepartment(e.target.value) ? e.target.value : "" })}>
        <option value="">{t("reserve.fulfillment.departmentPlaceholder")}</option>
        {departments.map((d) => <option key={d} value={d}>{departmentNames[d]}</option>)}
      </SelectField>
      <TextField label={t("reserve.fulfillment.commune")} list={communes} autoComplete="address-level2" maxLength={80} value={address.commune} error={errors.commune} onChange={(e) => onChange({ commune: e.target.value })} />
      <datalist id={communes}>{suggest.communes.map((c) => <option key={c} value={c} />)}</datalist>
      <TextField label={t("reserve.fulfillment.locality")} optional list={localities} autoComplete="address-level3" maxLength={80} className="sm:col-span-2" value={address.locality} onChange={(e) => onChange({ locality: e.target.value })} />
      <datalist id={localities}>{suggest.localities.map((l) => <option key={l} value={l} />)}</datalist>
      <TextField label={t("reserve.fulfillment.street")} hint={t("reserve.fulfillment.streetHint")} autoComplete="street-address" maxLength={160} className="sm:col-span-2" value={address.street} error={errors.street} onChange={(e) => onChange({ street: e.target.value })} />
      <TextAreaField label={t("reserve.fulfillment.directions")} hint={t("reserve.fulfillment.directionsHint")} optional rows={2} maxLength={300} className="sm:col-span-2" value={address.directions} onChange={(e) => onChange({ directions: e.target.value })} />
    </div>
  );
}

/** What the store answered about this destination: the fee and estimate, or why it cannot deliver there, with pickup offered instead. */
export function DeliveryVerdict({ quote, loading, error, reload, ready, onUsePickup, zones = [] }: {
  quote: CheckoutQuote | undefined; loading: boolean; error: unknown; reload: () => void;
  /** Department and commune are filled in, so the question can be asked. */
  ready: boolean;
  /** Absent when pickup is not open. */
  onUsePickup?: () => void;
  /** The store's published zones: the days a zone delivers on are theirs to state (the quote answers with the fee and the estimate only). */
  zones?: DeliveryZoneView[];
}) {
  const t = useT();
  const locale = useLocale();
  if (!ready) return <p className="text-label font-normal text-ink-soft">{t("reserve.fulfillment.enterPlace")}</p>;
  if (error != null) return <ApiErrorState className="py-4" error={error} onRetry={reload} />;
  const answer = quote?.delivery;
  if (loading || !quote || !answer) return <p role="status" className="text-label font-normal text-ink-soft">{t("reserve.fulfillment.checking")}</p>;
  if (answer.status === "AVAILABLE") {
    const days = dayRange(answer.minDays, answer.maxDays);
    const weekdays = zones.find((z) => z.name === answer.zoneName)?.deliveryDays ?? [];
    return (
      <div role="status" data-testid="delivery-available" className="flex gap-3 rounded-card bg-success-bg p-4">
        <Truck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-fg" />
        <div className="text-label min-w-0 font-normal">
          <p className="font-semibold text-success-fg">{t("reserve.fulfillment.available", { zone: answer.zoneName ?? "" })}</p>
          <p className="mt-1 text-ink">{t("reserve.fulfillment.fee", { fee: formatMoney(answer.fee!, locale) })}</p>
          {days && <p className="text-ink-soft">{t("reserve.fulfillment.eta", { days })}</p>}
          {weekdays.length > 0 && <p className="text-ink-soft">{t("delivery.schedule")} : {weekdays.map((d) => t(`delivery.weekday.${d}`)).join(", ")}</p>}
        </div>
      </div>
    );
  }
  const minimum = answer.minimumOrder;
  return (
    <Alert tone="warning" live="polite" title={t("reserve.fulfillment.unavailableTitle")}>
      <p data-testid="delivery-unavailable">
        {t(`reserve.fulfillment.status.${answer.status}`, {
          zone: answer.zoneName ?? "",
          currency: quote.subtotal.currency,
          minimum: minimum ? formatMoney(minimum, locale) : "",
          missing: minimum ? formatMoney({ amount: Math.max(0, minimum.amount - quote.subtotal.amount), currency: minimum.currency }, locale) : "",
        })}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {onUsePickup && <Button size="sm" variant="outline" onClick={onUsePickup}><Store aria-hidden className="size-4" />{t("reserve.fulfillment.usePickup")}</Button>}
        <Link href="/info/delivery" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">{t("reserve.fulfillment.seeZones")}</Link>
      </div>
    </Alert>
  );
}
