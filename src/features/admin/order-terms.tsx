"use client";

import { useState } from "react";
import { AdminErrorState } from "@/components/ui/admin-error";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/states";
import { useT } from "@/i18n/provider";
import { apiErrorKey, fieldProblems, isVersionConflict } from "@/lib/api/errors";
import { useAction, useAdminResource } from "@/lib/api/admin/hooks";
import { getOrderTerms, publishOrderTerms, unpublishOrderTerms, type OrderTermsDto } from "@/lib/api/admin/terms";
import { announceAdminChange } from "@/lib/api/admin/signals";

/**
 * Order conditions: the owner publishes the version label of the terms customers accept (and where to read them). Nothing published = nothing is asked and ordering is never blocked;
 * published = the server requires the acceptance on every order. The terms TEXT is the business's own (legal pages), only its label and link are recorded here.
 */
export function OrderTermsSettings() {
  const t = useT();
  const res = useAdminResource("order-terms", (signal) => getOrderTerms({ signal }));
  if (res.error != null && !res.data) return <AdminErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <div role="status" aria-label={t("common.loading")}><Skeleton className="h-40 w-full" /></div>;
  return <TermsForm key={`${res.data.storedVersion}:${res.data.version}`} terms={res.data} onSaved={() => { res.reload(); announceAdminChange(); }} />;
}

function TermsForm({ terms, onSaved }: { terms: OrderTermsDto; onSaved: () => void }) {
  const t = useT();
  const action = useAction();
  const [version, setVersion] = useState(terms.version ?? "");
  const [url, setUrl] = useState(terms.url ?? "");
  const [versionError, setVersionError] = useState<string | null>(null);

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!version.trim()) { setVersionError(t("adminTerms.versionRequired")); return; }
    setVersionError(null);
    const result = await action.run(() => publishOrderTerms({ version: version.trim(), url: url.trim() || undefined, storedVersion: terms.storedVersion }));
    if (result.ok) onSaved();
  };
  const unpublish = async () => {
    const result = await action.run(() => unpublishOrderTerms(terms.storedVersion));
    if (result.ok) onSaved();
  };

  const fields = fieldProblems(action.error);
  const shownVersionError = versionError ?? (fields.version ? t(fields.version === "required" ? "adminTerms.versionRequired" : "adminTerms.versionInvalid") : null);
  return (
    <form onSubmit={publish} className="space-y-4 rounded-card border border-line bg-surface p-5" noValidate>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3">{t("adminTerms.title")}</h2>
        <Badge tone={terms.published ? "success" : "neutral"}>{terms.published ? t("adminTerms.published", { version: terms.version ?? "" }) : t("adminTerms.notPublished")}</Badge>
      </div>
      <p className="text-label font-normal text-ink-soft">{t("adminTerms.intro")}</p>
      {terms.source === "CONFIGURATION" && <Alert tone="info">{t("adminTerms.fromConfiguration")}</Alert>}
      {!terms.published && <Alert tone="success">{t("adminTerms.noneConsequence")}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("adminTerms.version")} hint={t("adminTerms.versionHint")} value={version} onChange={(e) => { setVersion(e.target.value); setVersionError(null); }} error={shownVersionError ?? undefined} maxLength={40} />
        <TextField label={t("adminTerms.link")} optional hint={t("adminTerms.linkHint")} value={url} onChange={(e) => setUrl(e.target.value)} error={fields.url ? t("adminTerms.linkInvalid") : undefined} inputMode="url" />
      </div>
      {action.error != null && !shownVersionError && !fields.url && <Alert tone="danger">{t(isVersionConflict(action.error) ? "adminTerms.conflict" : apiErrorKey(action.error))}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={action.pending}>{terms.published ? t("adminTerms.update") : t("adminTerms.publish")}</Button>
        <Button type="button" variant="ghost" disabled={action.pending || terms.source !== "STORE"} onClick={() => void unpublish()}>{t("adminTerms.unpublish")}</Button>
      </div>
    </form>
  );
}
