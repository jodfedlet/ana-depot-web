"use client";

import { useState } from "react";
import { AdminErrorState } from "@/components/ui/admin-error";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, TextField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/states";
import { useT } from "@/i18n/provider";
import { apiErrorKey, fieldProblems, isVersionConflict } from "@/lib/api/errors";
import { clearPaymentMethod, listPaymentMethods, newIdempotencyKey, savePaymentMethod, type PaymentMethodDto } from "@/lib/api/admin/manual-payments";
import { useAction, useAdminResource } from "@/lib/api/admin/hooks";
import { formatHaitianPhone, tryNormalizeHaitianPhone } from "@/lib/payments/haitian-phone";
import { useUnsavedChanges } from "./admin-shell";

/** Owner settings for MonCash and NatCash. A method is offered only with a valid Haitian number and private receipt storage. */
export function PaymentMethodsSettings() {
  const t = useT();
  const res = useAdminResource("payment-methods", (signal) => listPaymentMethods({ signal }));
  if (res.error != null && !res.data) return <AdminErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <div role="status" aria-label={t("common.loading")}><Skeleton className="h-64 w-full" /></div>;
  return (
    <div className="space-y-4">
      {!res.data.receiptStorageConfigured && <Alert tone="warning" title={t("admin.manualPay.storageTitle")}>{t("admin.manualPay.storageText")}</Alert>}
      <p className="text-label font-normal text-ink-soft">{t("admin.manualPay.settingsIntro")}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {res.data.methods.map((method) => <MethodCard key={method.method} method={method} storageReady={res.data!.receiptStorageConfigured} onSaved={res.reload} />)}
      </div>
    </div>
  );
}

function MethodCard({ method, storageReady, onSaved }: { method: PaymentMethodDto; storageReady: boolean; onSaved: () => void }) {
  const t = useT();
  const action = useAction();
  const [phone, setPhone] = useState(method.phone ? formatHaitianPhone(method.phone) : "");
  const [enabled, setEnabled] = useState(method.enabled);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const dirty = phone !== (method.phone ? formatHaitianPhone(method.phone) : "") || enabled !== method.enabled;
  useUnsavedChanges(dirty);

  const save = async (nextEnabled: boolean) => {
    const typed = phone.trim();
    const normalized = typed ? tryNormalizeHaitianPhone(typed) : null;
    if (typed && !normalized) { setPhoneError(t("admin.manualPay.phoneInvalid")); return; }
    if (nextEnabled && !normalized && !method.phone) { setPhoneError(t("admin.manualPay.phoneRequired")); return; }
    if (nextEnabled && !storageReady) { setPhoneError(t("admin.manualPay.storageText")); return; }
    setPhoneError(null);
    const result = await action.run(() => savePaymentMethod(method.method, { phone: normalized ?? "", enabled: nextEnabled, version: method.version }, { idempotencyKey: newIdempotencyKey() }));
    if (result.ok) onSaved();
  };

  const clear = async () => {
    const result = await action.run(() => clearPaymentMethod(method.method, method.version, { idempotencyKey: newIdempotencyKey() }));
    if (result.ok) { setPhone(""); setEnabled(false); onSaved(); }
  };

  const fields = fieldProblems(action.error);
  const shownPhoneError = phoneError ?? (fields.phone === "required" ? t("admin.manualPay.phoneRequired") : fields.phone ? t("admin.manualPay.phoneInvalid") : null);

  return (
    <form className="space-y-4 rounded-card border border-line bg-surface p-5" onSubmit={(e) => { e.preventDefault(); void save(enabled); }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3">{t(`admin.manualPay.method.${method.method}`)}</h2>
        <Badge tone={method.available ? "success" : "neutral"}>{method.available ? t("admin.manualPay.available") : t("admin.manualPay.unavailable")}</Badge>
      </div>
      <TextField label={t("admin.manualPay.phone")} hint={t("admin.manualPay.phoneHint")} value={phone} onChange={(e) => { setPhone(e.target.value); setPhoneError(null); }} error={shownPhoneError ?? undefined} inputMode="tel" autoComplete="tel" />
      <Checkbox label={t("admin.manualPay.enabled")} description={t("admin.manualPay.enabledHint")} checked={enabled} disabled={!storageReady && !method.enabled} onChange={(e) => setEnabled(e.target.checked)} />
      {action.error != null && !shownPhoneError && <Alert tone="danger">{t(isVersionConflict(action.error) ? "admin.manualPay.conflict" : apiErrorKey(action.error))}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={action.pending}>{t("common.save")}</Button>
        <Button type="button" variant="outline" disabled={action.pending || !method.enabled} onClick={() => void save(false)}>{t("admin.manualPay.disable")}</Button>
        <Button type="button" variant="ghost" disabled={action.pending || (!method.phone && !method.enabled)} onClick={() => void clear()}>{t("admin.manualPay.clear")}</Button>
      </div>
    </form>
  );
}
