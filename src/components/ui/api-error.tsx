"use client";

import { useT } from "@/i18n/provider";
import { apiErrorKey, problemOf } from "@/lib/api/errors";
import { ErrorState } from "./states";

/**
 * A failed server call, shown with a translated, customer-safe message (never the backend's raw text or diagnostic code) and a retry. A correlation id ("Référence")
 * may identify the matching request in the API logs without exposing internal diagnostics.
 */
export function ApiErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const t = useT();
  const problem = problemOf(error);
  const details = problem?.correlationId ? [t("dataState.detailsRef", { id: problem.correlationId })] : [];
  return <ErrorState className={className} title={t("dataState.errorTitle")} message={t(apiErrorKey(error))} details={details} onRetry={onRetry} />;
}
