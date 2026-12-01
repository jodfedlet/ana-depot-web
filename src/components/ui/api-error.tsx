"use client";

import { useT } from "@/i18n/provider";
import { apiErrorKey, problemOf } from "@/lib/api/errors";
import { ErrorState } from "./states";

/**
 * A failed server call, shown with a translated, customer-safe message (never the backend's raw text) and a retry. Below the message: the stable error code and,
 * when the API (or this app) assigned one, the correlation id ("Référence") that finds the same request in the server logs. These are facts for support, not the explanation.
 */
export function ApiErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const t = useT();
  const problem = problemOf(error);
  const details = [t("dataState.detailsCode", { code: problem?.code ?? "unexpected_error" }), ...(problem?.correlationId ? [t("dataState.detailsRef", { id: problem.correlationId })] : [])];
  return <ErrorState className={className} title={t("dataState.errorTitle")} message={t(apiErrorKey(error))} details={details} onRetry={onRetry} />;
}
