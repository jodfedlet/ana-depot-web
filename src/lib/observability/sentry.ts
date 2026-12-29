/**
 * The sink of `report.ts`: sends a report to Sentry, from builds with `VITE_SENTRY_DSN`. The SDK is only the carrier. Its own collectors (page address, clicks,
 * console, sessions) stay off, so what leaves is the report and nothing else. It loads in its own chunk, after the page.
 */
import type { AppEnv } from "@/core/config/env";
import { reportClientError, setErrorSink, type ClientErrorReport } from "./report";

/** Pure: exported for tests. The same failure on the same page is one issue, whoever meets it. */
export function toEvent({ name, message, code, status, correlationId, path }: ClientErrorReport) {
  return {
    level: "error" as const,
    exception: { values: [{ type: name, value: message ?? code ?? name }] },
    fingerprint: [name, code ?? message ?? "", path ?? ""],
    tags: { code, status, correlationId, path },
  };
}

export function startErrorReporting(env: Pick<AppEnv, "sentryDsn" | "environment" | "release" | "production">): void {
  if (!env.production || !env.sentryDsn) return;
  const sending = import("@sentry/browser")
    .then(({ init, captureEvent }) => {
      init({
        dsn: env.sentryDsn, environment: env.environment, release: env.release || undefined, defaultIntegrations: false,
        initialScope: { tags: { product: "ana-depot", service: "ana-depot-web" } },
      });
      return captureEvent;
    })
    .catch(() => null);
  setErrorSink((report) => void sending.then((send) => send?.(toEvent(report))).catch(() => undefined));
  // What no page's error boundary sees.
  window.addEventListener("error", (e) => reportClientError(e.error));
  window.addEventListener("unhandledrejection", (e) => reportClientError(e.reason));
}
