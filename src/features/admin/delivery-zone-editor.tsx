import { MapPinned, Plus, Save, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { ActionError, AdminErrorState } from "@/components/ui/admin-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Checkbox, SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { PaymentStatusBadge, ReservationStatusBadge } from "@/features/reservations/shared";
import { Link } from "@/components/navigation/link";
import { useAppRouter } from "@/components/navigation/use-app-router";
import { useT } from "@/i18n/provider";
import type { AdminZone, ZoneStatusDto } from "@/lib/api/admin/dto";
import { createDeliveryZone, deleteDeliveryZone, getDeliveryZone, listReservations, updateDeliveryZone } from "@/lib/api/admin/endpoints";
import { useAction, useAdminResource } from "@/lib/api/admin/hooks";
import { orderInfo } from "@/lib/admin/order-info";
import { announceAdminChange } from "@/lib/api/admin/signals";
import { fieldErrorKey, fieldProblems, problemOf } from "@/lib/api/errors";
import { type ZoneErrors, type ZoneForm, emptyArea, emptyZoneForm, serverZoneErrors, validateZone, zoneRequest, zoneToForm } from "@/lib/admin/zone-form";
import { Combobox } from "@/components/ui/combobox";
import { useHaitiDivisions } from "@/lib/api/geo-hooks";
import { departmentDatasetIds, departmentNames, departments, isDepartment, weekdays } from "@/lib/delivery/types";
import { communesOf, searchKey } from "@/lib/geo/haiti";
import { focusFirstInvalid } from "@/lib/validation";
import { useAdminSession } from "./admin-identity";
import { useUnsavedChanges } from "./admin-shell";
import { zoneTone } from "./delivery-zones";

const STATUSES: ZoneStatusDto[] = ["ACTIVE", "PAUSED", "INACTIVE"];

function Section({ id, title, hint, children }: { id: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-card border border-line bg-surface p-5">
      <h2 id={id} className="text-h3">{title}</h2>
      {hint && <p className="text-caption mt-1 max-w-2xl text-ink-soft">{hint}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

const Back = () => {
  const t = useT();
  return <Link href="/admin/delivery" className="text-label inline-flex min-h-9 items-center font-semibold text-brand-700 underline underline-offset-4">← {t("adminDelivery.back")}</Link>;
};

/** Loads the zone as the server has it NOW; the form is rebuilt whenever its version changes (after a save or a conflict reload). */
export function DeliveryZoneEditor({ id }: { id: string }) {
  const t = useT();
  const res = useAdminResource(`delivery-zone:${id}`, (signal) => getDeliveryZone(id, { signal }));
  if (res.error != null && !res.data) {
    return problemOf(res.error)?.status === 404
      ? <EmptyState icon={<MapPinned aria-hidden />} title={t("adminDelivery.form.notFound")}><Back /></EmptyState>
      : <AdminErrorState error={res.error} onRetry={res.reload} />;
  }
  if (!res.data) return <div role="status" aria-label={t("adminCommon.loading")}><Skeleton className="h-8 w-64" /><Skeleton className="mt-6 h-96 w-full" /></div>;
  return <ZoneFormView key={res.data.version} zone={res.data} reload={res.reload} />;
}

export function NewDeliveryZone() {
  return <ZoneFormView />;
}

function ZoneFormView({ zone, reload }: { zone?: AdminZone; reload?: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useAppRouter();
  const { can } = useAdminSession();
  const manage = can("SETTINGS_MANAGE");
  const save = useAction();
  const remove = useAction();
  const formRef = useRef<HTMLFormElement>(null);
  const [initial] = useState<ZoneForm>(() => (zone ? zoneToForm(zone) : emptyZoneForm()));
  const [form, setForm] = useState<ZoneForm>(initial);
  const [errors, setErrors] = useState<ZoneErrors>({});
  const [confirm, setConfirm] = useState<"stop" | "delete" | null>(null);
  const [done, setDone] = useState(false);
  const dirty = !done && JSON.stringify(form) !== JSON.stringify(initial);
  useUnsavedChanges(dirty);

  const patch = (p: Partial<ZoneForm>) => setForm((f) => ({ ...f, ...p }));
  const geo = useHaitiDivisions(true); // communes are chosen from the dataset, never typed
  const error = (key: string) => (errors[key] ? t(fieldErrorKey(errors[key])) : undefined);
  const showErrors = (next: ZoneErrors) => {
    setErrors(next);
    window.setTimeout(() => focusFirstInvalid(formRef.current), 0);
  };

  const write = async () => {
    setConfirm(null);
    const body = zoneRequest(form, zone?.version);
    const result = await save.run(() => (zone ? updateDeliveryZone(zone.id, body) : createDeliveryZone(body)));
    if (!result.ok) {
      const problems = fieldProblems(result.error);
      if (Object.keys(problems).length) showErrors(serverZoneErrors(problems, body));
      return;
    }
    setDone(true);
    toast.show({ tone: "success", message: t(zone ? "adminDelivery.form.saved" : "adminDelivery.form.created") });
    announceAdminChange();
    if (zone) reload?.();
    else router.push("/admin/delivery");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateZone(form);
    if (Object.keys(found).length) { showErrors(found); return; }
    setErrors({});
    // Stopping a zone that takes orders affects customers at once: ask before.
    if (zone?.status === "ACTIVE" && form.status !== "ACTIVE") setConfirm("stop");
    else void write();
  };

  const destroy = async () => {
    if (!zone) return;
    const result = await remove.run(() => deleteDeliveryZone(zone.id, zone.version));
    setConfirm(null);
    if (!result.ok) return;
    setDone(true);
    toast.show({ tone: "success", message: t("adminDelivery.form.deleted") });
    announceAdminChange();
    router.push("/admin/delivery");
  };

  return (
    <div className="space-y-6">
      <header className="border-b border-ink pb-4">
        <Back />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-h2 break-words sm:text-[2rem]">{zone ? zone.name : t("adminDelivery.form.createTitle")}</h1>
          {zone && <Badge tone={zoneTone[zone.status]}>{t(`adminDelivery.zoneStatus.${zone.status}`)}</Badge>}
        </div>
      </header>
      {!manage && <Alert tone="info">{t("adminDelivery.form.readOnly")}</Alert>}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <form ref={formRef} onSubmit={submit} noValidate className="min-w-0">
          <fieldset disabled={!manage} className="min-w-0 space-y-6">
            <Section id="z-identity" title={t("adminDelivery.form.identity")}>
              <TextField label={t("adminDelivery.form.name")} hint={t("adminDelivery.form.nameHint")} value={form.name} maxLength={80} error={error("name")} onChange={(e) => patch({ name: e.target.value })} />
              <fieldset>
                <legend className="text-label mb-2 font-semibold">{t("adminDelivery.form.status")}</legend>
                <div className="space-y-2">
                  {STATUSES.map((s) => (
                    <label key={s} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-line-strong p-3 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50">
                      <input type="radio" name="zone-status" className="mt-1 size-4 accent-brand-700" checked={form.status === s} onChange={() => patch({ status: s })} />
                      <span><span className="text-label block font-semibold">{t(`adminDelivery.zoneStatus.${s}`)}</span><span className="text-caption block text-ink-soft">{t(`adminDelivery.zoneStatusHint.${s}`)}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </Section>

            <Section id="z-coverage" title={t("adminDelivery.form.coverage")} hint={t("adminDelivery.form.coverageHint")}>
              {error("areas") && <Alert tone="danger">{error("areas")}</Alert>}
              {geo.error != null && (
                <Alert tone="danger" live="polite" title={t("address.placesErrorTitle")}>
                  <p>{t("address.placesError")}</p>
                  <Button type="button" size="sm" variant="outline" className="mt-3" onClick={geo.reload}>{t("address.retry")}</Button>
                </Alert>
              )}
              <ol className="space-y-3">
                {form.areas.map((a, i) => {
                  const set = (p: Partial<typeof a>) => patch({ areas: form.areas.map((x, n) => (n === i ? { ...x, ...p } : x)) });
                  const choices = isDepartment(a.department) ? communesOf(geo.divisions, departmentDatasetIds[a.department]) : [];
                  // an area typed before the dataset: found by name when it is one of this department's communes, otherwise staff are asked to choose
                  const communeId = a.communeId || choices.find((c) => searchKey(c.name) === searchKey(a.commune))?.id || "";
                  const legacy = !communeId && a.commune.trim() !== "";
                  return (
                    <li key={i}>
                      <fieldset className="rounded-control border border-line p-3">
                        <legend className="text-caption px-1 text-ink-muted">{t("adminDelivery.form.area", { number: i + 1 })}</legend>
                        <div className="grid items-start gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
                          <SelectField label={t("adminDelivery.form.department")} value={a.department} error={error(`areas[${i}].department`)} onChange={(e) => set({ department: e.target.value, communeId: "", commune: "", locality: "" })}>
                            <option value="">{t("adminDelivery.form.chooseDepartment")}</option>
                            {departments.map((d) => <option key={d} value={d}>{departmentNames[d]}</option>)}
                          </SelectField>
                          <Combobox label={t("adminDelivery.form.commune")} optional disabled={!isDepartment(a.department) || !geo.divisions}
                            placeholder={!isDepartment(a.department) ? t("address.communeWaiting") : geo.divisions ? t("address.communePlaceholder") : geo.error != null ? t("address.placesErrorTitle") : t("common.loading")}
                            hint={legacy ? t("adminDelivery.form.communeLegacy", { name: a.commune }) : t("adminDelivery.form.communeHint")}
                            options={choices.map((c) => ({ value: c.id, label: c.name }))} value={communeId} noResults={t("address.noResults")}
                            error={error(`areas[${i}].communeId`) ?? error(`areas[${i}].commune`)}
                            onChange={(id) => set({ communeId: id, commune: choices.find((c) => c.id === id)?.name ?? "", ...(id ? {} : { locality: "" }) })} />
                          <TextField label={t("adminDelivery.form.locality")} optional disabled={!communeId && !legacy} value={a.locality} maxLength={80} onChange={(e) => set({ locality: e.target.value })} />
                          <Button type="button" variant="ghost" className="sm:mt-7" disabled={form.areas.length === 1} aria-label={t("adminDelivery.form.removeArea", { number: i + 1 })} onClick={() => patch({ areas: form.areas.filter((_, n) => n !== i) })}><Trash2 aria-hidden className="size-4" /></Button>
                        </div>
                      </fieldset>
                    </li>
                  );
                })}
              </ol>
              <Button type="button" variant="outline" size="sm" onClick={() => patch({ areas: [...form.areas, { ...emptyArea(), department: form.areas.at(-1)?.department ?? "" }] })}><Plus aria-hidden className="size-4" />{t("adminDelivery.form.addArea")}</Button>
            </Section>

            <Section id="z-fees" title={t("adminDelivery.form.fees")} hint={t("adminDelivery.form.feesHint")}>
              {error("rates") && <Alert tone="danger">{error("rates")}</Alert>}
              {form.rates.map((r) => {
                const set = (p: Partial<typeof r>) => patch({ rates: form.rates.map((x) => (x.currency === r.currency ? { ...x, ...p } : x)) });
                return (
                  <div key={r.currency} className="rounded-control border border-line p-3">
                    <Checkbox label={t("adminDelivery.form.deliverIn", { currency: r.currency })} checked={r.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
                    {r.enabled && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <TextField label={t("adminDelivery.form.fee", { currency: r.currency })} inputMode="decimal" value={r.fee} error={error(`rates.${r.currency}.fee`)} onChange={(e) => set({ fee: e.target.value })} />
                        <TextField label={t("adminDelivery.form.minimum", { currency: r.currency })} optional inputMode="decimal" value={r.minimumOrder} error={error(`rates.${r.currency}.minimumOrder`)} onChange={(e) => set({ minimumOrder: e.target.value })} />
                      </div>
                    )}
                  </div>
                );
              })}
            </Section>

            <Section id="z-timing" title={t("adminDelivery.form.timing")} hint={t("adminDelivery.form.timingHint")}>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label={t("adminDelivery.form.minDays")} optional inputMode="numeric" value={form.minDays} error={error("minDays")} onChange={(e) => patch({ minDays: e.target.value })} />
                <TextField label={t("adminDelivery.form.maxDays")} optional inputMode="numeric" value={form.maxDays} error={error("maxDays")} onChange={(e) => patch({ maxDays: e.target.value })} />
              </div>
              <fieldset>
                <legend className="text-label mb-2 font-semibold">{t("adminDelivery.form.days")}</legend>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                  {weekdays.map((d) => <Checkbox key={d} className="min-h-11 items-center" label={t(`delivery.weekday.${d}`)} checked={form.deliveryDays.includes(d)} onChange={(e) => patch({ deliveryDays: weekdays.filter((x) => (x === d ? e.target.checked : form.deliveryDays.includes(x))) })} />)}
                </div>
              </fieldset>
              <fieldset>
                <legend className="text-label mb-2 font-semibold">{t("adminDelivery.form.notes")}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextAreaField lang="fr" label={t("adminDelivery.form.notesFr")} optional rows={3} maxLength={500} value={form.notesFr} onChange={(e) => patch({ notesFr: e.target.value })} />
                  <TextAreaField lang="ht" label={t("adminDelivery.form.notesHt")} optional rows={3} maxLength={500} value={form.notesHt} onChange={(e) => patch({ notesHt: e.target.value })} />
                </div>
              </fieldset>
            </Section>

            {Object.keys(errors).length > 0 && <Alert tone="danger" live="assertive">{t("adminDelivery.form.fixErrors")}</Alert>}
            <ActionError error={save.error} onReload={reload} />
            {manage && <Button type="submit" loading={save.pending} disabled={!!zone && !dirty}><Save aria-hidden className="size-4" />{t(zone ? "adminDelivery.form.save" : "adminDelivery.form.create")}</Button>}
          </fieldset>
        </form>

        {zone && (
          <div className="min-w-0 space-y-6">
            <ZoneOrders zoneId={zone.id} />
            {manage && (
              <section aria-labelledby="z-delete" className="rounded-card border border-line bg-surface p-5">
                <h2 id="z-delete" className="text-h3">{t("adminDelivery.form.delete")}</h2>
                {zone.totalOrders > 0 ? <p className="text-label mt-2 font-normal text-ink-soft">{t("adminDelivery.form.inUse")}</p> : <Button variant="danger" className="mt-3" onClick={() => setConfirm("delete")}><Trash2 aria-hidden className="size-4" />{t("adminDelivery.form.delete")}</Button>}
                <div className="mt-3 empty:mt-0"><ActionError error={remove.error} onReload={reload} /></div>
              </section>
            )}
          </div>
        )}
      </div>

      <Drawer open={confirm !== null} onClose={() => setConfirm(null)} title={t(confirm === "delete" ? "adminDelivery.form.deleteTitle" : "adminDelivery.form.stopTitle")} side="center"
        footer={<div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => setConfirm(null)}>{t("adminCommon.cancel")}</Button>
          <Button variant="danger" loading={save.pending || remove.pending} onClick={() => void (confirm === "delete" ? destroy() : write())}>{t(confirm === "delete" ? "adminDelivery.form.delete" : "adminDelivery.form.stopConfirm")}</Button></div>}>
        <p className="text-label font-normal text-ink-soft">{t(confirm === "delete" ? "adminDelivery.form.deleteText" : "adminDelivery.form.stopText")}</p>
      </Drawer>
    </div>
  );
}

/** The latest orders sent to this zone, so a change is made knowing what is in progress. */
function ZoneOrders({ zoneId }: { zoneId: string }) {
  const t = useT();
  const res = useAdminResource(`zone-orders:${zoneId}`, (signal) => listReservations({ zoneId, size: 5 }, { signal }));
  return (
    <section aria-labelledby="z-orders" className="rounded-card border border-line bg-surface">
      <h2 id="z-orders" className="text-h3 border-b border-line px-5 py-4">{t("adminDelivery.orders.title")}</h2>
      {res.error != null && !res.data ? <AdminErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <Skeleton className="m-5 h-24" /> : res.data.items.length === 0 ? (
        <p className="text-label px-5 py-6 font-normal text-ink-soft">{t("adminDelivery.orders.none")}</p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {res.data.items.map((r) => (
              <li key={r.id}>
                <Link href={`/admin/reservations/${r.reference}`} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 hover:bg-sand-50">
                  <span className="text-label min-w-0 flex-1 whitespace-nowrap font-semibold" translate="no">{r.reference}</span>
                  <ReservationStatusBadge status={r.status.toLowerCase() as Lowercase<typeof r.status>} order={orderInfo(r)} />
                  <PaymentStatusBadge status={r.paymentStatus.toLowerCase() as Lowercase<typeof r.paymentStatus>} />
                </Link>
              </li>
            ))}
          </ul>
          <p className="border-t border-line px-5 py-2"><Link href={`/admin/reservations?zoneId=${zoneId}`} className="text-label inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">{t("adminDelivery.orders.all")}</Link></p>
        </>
      )}
    </section>
  );
}
