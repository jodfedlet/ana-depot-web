import { Store, Truck } from "lucide-react";
import { useId, useMemo } from "react";
import { Alert } from "@/components/ui/alert";
import { ApiErrorState } from "@/components/ui/api-error";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { TextAreaField, TextField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/states";
import { Link } from "@/components/navigation/link";
import { useLocale, useT } from "@/i18n/provider";
import { useHaitiDivisions } from "@/lib/api/geo-hooks";
import { dayRange, placeSuggestions } from "@/lib/delivery/places";
import { departmentOfDatasetId, type CheckoutQuote, type DeliveryZoneView } from "@/lib/delivery/types";
import { isHaiti, withCommune, withCountry, withDepartment, withSection, type AddressDraft, type AddressErrorCode, type AddressErrors } from "@/lib/geo/address";
import { countries, HAITI } from "@/lib/geo/countries";
import { communesOf, departmentsOf, findCommune, sectionsOf } from "@/lib/geo/haiti";
import { formatMoney } from "@/lib/money";

export { emptyAddress, type AddressDraft, type AddressErrors } from "@/lib/geo/address";

/**
 * Where the order goes, revealed step by step: country → (Haiti) département → commune → section communale → address details; (elsewhere) the address as that
 * country writes it. Haitian places are chosen from the dataset the API serves, never typed; each choice clears the choices below it (lib/geo/address.ts).
 * `contactPhone` is the order's contact number, shown so the customer knows a second one is not needed.
 */
export function DeliveryForm({ address, errors, onChange, zones, contactPhone }: {
  address: AddressDraft; errors: AddressErrors; onChange: (next: AddressDraft) => void; zones: DeliveryZoneView[]; contactPhone: string;
}) {
  const t = useT();
  const locale = useLocale();
  const localities = useId();
  const haiti = isHaiti(address);
  const geo = useHaitiDivisions(haiti);
  const set = (patch: Partial<AddressDraft>) => onChange({ ...address, ...patch });
  const message = (code?: AddressErrorCode) => (code ? t(`address.errors.${code}`) : undefined);

  const countryOptions = useMemo<ComboboxOption[]>(() => countries(locale).map((c) => ({ value: c.code, label: c.name, prefix: c.flag })), [locale]);
  const departmentOptions = useMemo<ComboboxOption[]>(() => departmentsOf(geo.divisions).map((d) => ({ value: d.id, label: d.name })), [geo.divisions]);
  const communeOptions = useMemo<ComboboxOption[]>(() => communesOf(geo.divisions, address.departmentId).map((c) => ({ value: c.id, label: c.name })), [geo.divisions, address.departmentId]);
  const sectionOptions = useMemo<ComboboxOption[]>(() => sectionsOf(geo.divisions, address.departmentId, address.communeId).map((s) => ({ value: s.id, label: s.name })),
    [geo.divisions, address.departmentId, address.communeId]);

  // neighbourhoods the store's zones name in this commune: typing help only, the server decides
  const department = departmentOfDatasetId(address.departmentId);
  const commune = findCommune(geo.divisions, address.departmentId, address.communeId);
  const suggestions = department && commune ? placeSuggestions(zones, department, commune.name).localities : [];

  const details = (
    <>
      <TextField label={t("address.street")} requiredMark hint={t("address.streetHint")} autoComplete="address-line1" maxLength={200} className="sm:col-span-2"
        value={address.street} error={message(errors.street)} onChange={(e) => set({ street: e.target.value })} />
      {!haiti && (
        <TextField label={t("address.addressLine2")} optional autoComplete="address-line2" maxLength={120} className="sm:col-span-2"
          value={address.addressLine2} error={message(errors.addressLine2)} onChange={(e) => set({ addressLine2: e.target.value })} />
      )}
      <TextField label={t("address.landmark")} optional hint={t("address.landmarkHint")} maxLength={200} className="sm:col-span-2"
        value={address.landmark} error={message(errors.landmark)} onChange={(e) => set({ landmark: e.target.value })} />
      <TextAreaField label={t("address.directions")} optional hint={t("address.directionsHint")} rows={2} maxLength={500} className="sm:col-span-2"
        value={address.directions} error={message(errors.directions)} onChange={(e) => set({ directions: e.target.value })} />
      <TextField label={t("address.phone")} optional type="tel" inputMode="tel" autoComplete="tel" maxLength={32} className="sm:col-span-2"
        hint={t("address.phoneHint", { phone: contactPhone })} value={address.phone} error={message(errors.phone)} onChange={(e) => set({ phone: e.target.value })} />
    </>
  );

  return (
    <div className="space-y-4" data-testid="delivery-form">
      <p className="text-caption text-ink-muted">{t("address.requiredNote")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Combobox label={t("address.country")} requiredMark className="sm:col-span-2" name="country" autoComplete="country"
          placeholder={t("address.countryPlaceholder")} options={countryOptions} value={address.country} noResults={t("address.noResults")}
          error={message(errors.country)} onChange={(code) => onChange(withCountry(address, code))} />

        {haiti && geo.error != null && (
          <Alert tone="danger" live="polite" className="sm:col-span-2" title={t("address.placesErrorTitle")}>
            <p>{t("address.placesError")}</p>
            <Button size="sm" variant="outline" className="mt-3" onClick={geo.reload}>{t("address.retry")}</Button>
          </Alert>
        )}
        {haiti && geo.error == null && !geo.divisions && (
          <div role="status" aria-label={t("address.loadingPlaces")} className="space-y-2 sm:col-span-2">
            <p className="text-label font-normal text-ink-soft">{t("address.loadingPlaces")}</p>
            <Skeleton className="h-11 w-full" />
          </div>
        )}
        {haiti && geo.divisions && (
          <>
            <Combobox label={t("address.department")} requiredMark name="department" placeholder={t("address.departmentPlaceholder")}
              options={departmentOptions} value={address.departmentId} noResults={t("address.noResults")} error={message(errors.departmentId)}
              onChange={(id) => onChange(withDepartment(address, id))} />
            <Combobox label={t("address.commune")} requiredMark name="commune" disabled={!address.departmentId}
              placeholder={address.departmentId ? t("address.communePlaceholder") : t("address.communeWaiting")}
              options={communeOptions} value={address.communeId} noResults={t("address.noResults")} error={message(errors.communeId)}
              onChange={(id) => onChange(withCommune(address, id))} />
            <Combobox label={t("address.section")} optional name="section" className="sm:col-span-2" disabled={!address.communeId}
              placeholder={address.communeId ? t("address.sectionPlaceholder") : t("address.sectionWaiting")} hint={t("address.sectionHint")}
              options={sectionOptions} value={address.sectionId} noResults={t("address.noResults")} error={message(errors.sectionId)}
              onChange={(id) => onChange(withSection(address, id))} />
            {address.communeId && (
              <>
                <TextField label={t("address.locality")} requiredMark hint={t("address.localityHint")} list={suggestions.length ? localities : undefined} maxLength={80}
                  className="sm:col-span-2" value={address.locality} error={message(errors.locality)} onChange={(e) => set({ locality: e.target.value })} />
                {suggestions.length > 0 && <datalist id={localities}>{suggestions.map((l) => <option key={l} value={l} />)}</datalist>}
                {details}
              </>
            )}
          </>
        )}

        {address.country !== "" && address.country !== HAITI && (
          <>
            <TextField label={t("address.city")} requiredMark autoComplete="address-level2" maxLength={80} value={address.city} error={message(errors.city)} onChange={(e) => set({ city: e.target.value })} />
            <TextField label={t("address.region")} optional autoComplete="address-level1" maxLength={80} value={address.region} error={message(errors.region)} onChange={(e) => set({ region: e.target.value })} />
            <TextField label={t("address.district")} optional autoComplete="address-level3" maxLength={80} value={address.district} error={message(errors.district)} onChange={(e) => set({ district: e.target.value })} />
            <TextField label={t("address.postalCode")} optional autoComplete="postal-code" maxLength={16} value={address.postalCode} error={message(errors.postalCode)} onChange={(e) => set({ postalCode: e.target.value })} />
            {details}
          </>
        )}
      </div>
    </div>
  );
}

/** What the store answered about this destination: the fee and estimate, or why it cannot deliver there, with pickup offered instead. */
export function DeliveryVerdict({ quote, loading, error, reload, ready, abroad, onUsePickup, zones = [] }: {
  quote: CheckoutQuote | undefined; loading: boolean; error: unknown; reload: () => void;
  /** The place is chosen, so the question can be asked. */
  ready: boolean;
  /** A country other than Haiti is chosen (the prompt asks for the city instead of the department and commune). */
  abroad?: boolean;
  /** Absent when pickup is not open. */
  onUsePickup?: () => void;
  /** The store's published zones: the days a zone delivers on are theirs to state (the quote answers with the fee and the estimate only). */
  zones?: DeliveryZoneView[];
}) {
  const t = useT();
  const locale = useLocale();
  if (!ready) return <p className="text-label font-normal text-ink-soft">{t(abroad ? "address.enterPlaceAbroad" : "address.enterPlace")}</p>;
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
