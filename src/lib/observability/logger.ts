/**
 * Lightweight structured logging for the web app (browser AND server). One line per event, searchable by `event` and `cid` (the correlation id that also
 * appears in the API's own log line and in the `X-Correlation-Id` response header).
 *
 *  - Browser: `console.<level>("[ana:api] api.request.ok GET /api/v1/admin/reservations 200 124ms cid=…", {fields})` — filter DevTools Console by `[ana:api]` or by a cid.
 *  - Server (Next.js / Workers): the same record as ONE JSON line, so a log drain can index `event`, `cid`, `status`…
 *
 * Levels: `warn`/`error` are always on (failures, timeouts, auth refusals, unexpected responses). Browser request lifecycle and other `debug`/`info` are ON in development,
 * and in production only when asked for: `NEXT_PUBLIC_API_DEBUG=true` at build time, `ANA_DEBUG=1` on the server, or `localStorage.setItem("ana.debug", "1")` in the browser.
 * Server-side API completions are always logged at info level with upstream URL and correlation id.
 * (reload to apply) — so a customer's browser console stays quiet and a developer can still switch the detail on for a live session.
 *
 * Privacy: fields are an allow-list of primitives; keys that look sensitive are dropped and values are trimmed. Callers must still never pass tokens, cookies, request or response
 * bodies, query VALUES, names, phone numbers, e-mail addresses or payment details (the redaction below is a safety net, not permission).
 */
export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogValue = string | number | boolean | null | undefined | readonly string[];
export type LogFields = Record<string, LogValue>;
export interface LogRecord { ts: string; level: LogLevel; scope: string; event: string; fields: Record<string, string | number | boolean | null | string[]> }
export type LogSink = (record: LogRecord) => void;

const RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };
const SENSITIVE_KEY = /token|authorization|cookie|password|secret|apikey|api_key|bearer|session|phone|e-?mail|card|iban|payment|receipt|body|name$/i;
const MAX_VALUE = 200;

interface Config { debug: boolean | null; sink: LogSink | null }
const config: Config = { debug: null, sink: null };

/** Test/monitoring seam. `debug: true|false` overrides the environment, `null` restores it; `sink` receives every record that passes the level filter (instead of the console). */
export function configureLogging(next: Partial<Config>): () => void {
  const previous = { ...config };
  Object.assign(config, next);
  return () => { Object.assign(config, previous); };
}

const isBrowser = () => typeof window !== "undefined";

/** True when request lifecycle detail should be logged. */
export function isDebugLogging(): boolean {
  if (config.debug !== null) return config.debug;
  if (process.env.NODE_ENV === "development") return true;
  if (process.env.NEXT_PUBLIC_API_DEBUG === "true") return true;
  try {
    if (isBrowser()) return window.localStorage.getItem("ana.debug") === "1";
  } catch { /* storage blocked */ }
  return !isBrowser() && process.env.ANA_DEBUG === "1";
}

/** True only for `next dev`: the place where requests carry an `_op` label (see lib/api/http.ts) so DevTools names are meaningful. */
export const isDevelopmentBuild = (): boolean => process.env.NODE_ENV === "development";

function clean(fields: LogFields): LogRecord["fields"] {
  const out: LogRecord["fields"] = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || SENSITIVE_KEY.test(key)) continue;
    if (Array.isArray(value)) out[key] = value.slice(0, 20).map((v) => String(v).slice(0, 60));
    else if (typeof value === "string") out[key] = value.slice(0, MAX_VALUE);
    else out[key] = value as number | boolean | null;
  }
  return out;
}

/** One-line human summary used as the console message in the browser. */
function summary(r: LogRecord): string {
  const f = r.fields;
  const head = [f.method, f.path].filter(Boolean).join(" ");
  const bits = [head, f.status !== undefined ? String(f.status) : f.code, f.durationMs !== undefined ? `${f.durationMs}ms` : null, f.cid ? `cid=${f.cid}` : null].filter(Boolean);
  return `[ana:${r.scope}] ${r.event}${bits.length ? ` ${bits.join(" ")}` : ""}`;
}

export function log(level: LogLevel, scope: string, event: string, fields: LogFields = {}): void {
  const serverApiEvent = !isBrowser() && ((scope === "api" && event.startsWith("api.server.")) || (scope === "web" && event.startsWith("server.api.")));
  if (RANK[level] < RANK.warn && !isDebugLogging() && !serverApiEvent) return;
  const record: LogRecord = { ts: new Date().toISOString(), level, scope, event, fields: clean(fields) };
  try {
    if (config.sink) return config.sink(record);
    const write = level === "debug" ? console.debug : level === "info" ? console.info : level === "warn" ? console.warn : console.error;
    if (isBrowser()) write(summary(record), record.fields);
    else write(JSON.stringify({ ts: record.ts, level, scope, event, ...record.fields }));
  } catch { /* logging must never break the call being logged */ }
}

export const logger = {
  debug: (scope: string, event: string, fields?: LogFields) => log("debug", scope, event, fields),
  info: (scope: string, event: string, fields?: LogFields) => log("info", scope, event, fields),
  warn: (scope: string, event: string, fields?: LogFields) => log("warn", scope, event, fields),
  error: (scope: string, event: string, fields?: LogFields) => log("error", scope, event, fields),
};

/**
 * A request path that is safe to log and to use as a label: the API prefix is kept, anything that looks like an identifier (UUID, reservation reference, long
 * numeric/mixed segment — a phone number, a customer key) becomes `:id`. The query string is never part of it.
 */
export function routeOf(path: string): string {
  return path.split("?")[0].split("/").map((segment) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment) || /^ANA-/i.test(segment) || (segment.length >= 8 && /\d/.test(segment)) ? ":id" : segment)).join("/");
}

/** `admin.reports.overview` for `/api/v1/admin/reports/overview`: the stable, human-readable label of an endpoint (used as the `_op` query parameter in development). */
export const operationOf = (path: string): string => routeOf(path).replace(/^\/api\/v\d+\//, "").split("/").filter(Boolean).join(".").replace(/:id/g, "_");
