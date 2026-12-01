/**
 * Typed HTTP boundary for the Ana Dépôt API (Spring Boot). The storefront (catalog, search, pickup, reservations, tracking, customer account)
 * goes through it (`lib/api/public.ts`); the administration screens still read browser-local demo stores (out of scope of the storefront phase).
 *
 * Conventions it implements:
 *  - `Authorization: Bearer <Supabase access token>`; the backend validates the token and decides authorization.
 *  - Errors follow RFC 9457 `application/problem+json` with a stable machine-readable `code`.
 *  - `Idempotency-Key` on writes that may be retried (reservation submit, payments, stock adjustments).
 *  - `X-Correlation-Id` on every request so a user action can be traced through frontend, API logs and audit events.
 */
import { isDevelopmentBuild, logger, operationOf, routeOf } from "@/lib/observability/logger";
import { isValidCorrelationId } from "@/lib/observability/correlation";

/** Browser requests use the same-origin Next.js proxy, whose upstream comes from runtime `API_BASE_URL`. */
export const SAME_ORIGIN_API_BASE = "same-origin";

export interface ApiProblem {
  status: number;
  /** Stable code from the API (e.g. `insufficient_stock`, `currency_mismatch`); client-side failures use `network_error` / `timeout` / `invalid_response`. */
  code: string;
  title?: string;
  detail?: string;
  /** Per-field validation problems, when the API sends them. */
  errors?: { field: string; code: string; message?: string }[];
  correlationId?: string;
  /** Seconds to wait before retrying (429/503), from `Retry-After`. */
  retryAfterSeconds?: number;
  /** Diagnostics filled by the client (never shown as the message, never sent anywhere): which call failed and how long it took. The path has identifiers replaced by `:id`. */
  method?: string;
  path?: string;
  durationMs?: number;
  attempts?: number;
}

export class ApiError extends Error {
  constructor(readonly problem: ApiProblem) {
    super(problem.detail ?? problem.title ?? problem.code);
    this.name = "ApiError";
  }
  /** Transient failures worth retrying; permanent ones (validation, authorization) never are. */
  get retryable(): boolean {
    const { status, code } = this.problem;
    return code !== "api_not_configured" && (code === "network_error" || code === "timeout" || status === 429 || status === 502 || status === 503 || status === 504);
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  getAccessToken?: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
  /** Per-attempt timeout; applies even when the caller passes its own abort signal. */
  timeoutMs?: number;
  newId?: () => string;
  /** Extra attempts for an idempotent GET after a transport failure or 502/503/504 (default 2). Writes are NEVER retried here. */
  retries?: number;
  /** Test seams for the backoff. */
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

/** Backoff for retry number `attempt` (1-based): exponential from 300 ms, capped at 3 s, with FULL jitter (uniform in [0, cap]) so clients that failed together do not retry together. */
export const backoffDelayMs = (attempt: number, random: () => number = Math.random): number => Math.round(random() * Math.min(3000, 300 * 2 ** (attempt - 1)));
/** What a GET may be retried after: nothing reached the app (network/timeout) or a gateway/availability error. 429 is NOT retried (it would only feed the limiter); 4xx are permanent. */
let warnedUnreachable = false;
/** A same-origin proxy failure has an HTTP response and is logged by the proxy; this covers browser transport errors only. */
function warnUnreachable(url: URL | string): void {
  if (warnedUnreachable || typeof window === "undefined") return;
  warnedUnreachable = true;
  try {
    console.warn(`[ana-depot] The browser could not reach the same-origin API endpoint ${new URL(url).pathname} from ${window.location.origin}.`);
  } catch { /* a malformed URL is reported by the call itself */ }
}

const retryableForGet = (p: ApiProblem) => p.code !== "api_not_configured" && (p.code === "network_error" || p.code === "timeout" || p.status === 502 || p.status === 503 || p.status === 504);

/** A call slower than this is logged as a warning even when it succeeded (a slow endpoint is a bug report waiting to happen). */
export const SLOW_REQUEST_MS = 3_000;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export const newIdempotencyKey = (): string => crypto.randomUUID();

/** A list value is sent as a repeated parameter (`attr=a:b&attr=c:d`). */
type Query = Record<string, string | number | boolean | string[] | undefined>;
interface WriteOptions { idempotencyKey?: string; signal?: AbortSignal }
interface CallOptions extends WriteOptions { query?: Query; form?: FormData; asBytes?: boolean }
/** A private file the API streams back (a payment receipt). The storage path is never part of this. */
export interface BinaryBody { bytes: ArrayBuffer; contentType: string }

export function createApiClient({ baseUrl, getAccessToken, fetchImpl = fetch, timeoutMs = 10_000, newId = () => crypto.randomUUID(), retries = 2, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), random = Math.random }: ApiClientOptions) {
  const root = baseUrl.replace(/\/+$/, "");

  /** One logical call. Only GET is retried (bounded, with jittered backoff); the same correlation id is kept across attempts so the logs show one story. */
  async function request<T>(method: string, path: string, body: unknown | undefined, opts: CallOptions = {}): Promise<T> {
    const maxAttempts = method === "GET" && !opts.asBytes ? 1 + Math.max(0, retries) : 1;
    const correlationId = newId();
    for (let attempt = 1; ; attempt++) {
      try {
        return await attemptOnce<T>(method, path, body, opts, correlationId, attempt);
      } catch (e) {
        const p = e instanceof ApiError ? e.problem : null;
        if (attempt >= maxAttempts || !p || !retryableForGet(p) || opts.signal?.aborted) {
          if (p) p.attempts = attempt;
          throw e;
        }
        const delay = backoffDelayMs(attempt, random);
        logger.warn("api", "api.request.retry", { method, path: routeOf(path), cid: correlationId, code: p.code, status: p.status, attempt, nextAttempt: attempt + 1, delayMs: delay });
        await sleep(delay);
        if (opts.signal?.aborted) throw e;
      }
    }
  }

  async function attemptOnce<T>(method: string, path: string, body: unknown, opts: CallOptions, correlationId: string, attempt: number): Promise<T> {
    const url = baseUrl === SAME_ORIGIN_API_BASE
      ? typeof window === "undefined" ? undefined : new URL(path, window.location.origin)
      : new URL(`${root}${path}`);
    const searchParams = url?.searchParams ?? new URLSearchParams(path.split("?")[1] ?? "");
    const route = routeOf(path);
    // In `next dev` every browser request is labelled `?_op=admin.reports.overview`: Chrome's Network "Name" column shows the last path segment plus the query, so `overview` / `reservations`
    // (which exist under several prefixes) stay distinguishable. The API ignores unknown parameters; production URLs are untouched.
    if (typeof window !== "undefined" && isDevelopmentBuild() && !(opts.query && "_op" in opts.query)) searchParams.set("_op", operationOf(path));
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (Array.isArray(v)) v.forEach((x) => searchParams.append(k, x));
      else if (v !== undefined) searchParams.set(k, String(v));
    }
    const requestUrl: URL | string = url ?? `${path.split("?")[0]}${searchParams.size ? `?${searchParams}` : ""}`;
    const headers: Record<string, string> = { Accept: opts.asBytes ? "application/octet-stream, application/json, application/problem+json" : "application/json, application/problem+json", "X-Correlation-Id": correlationId };
    const token = await getAccessToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;
    // A FormData body must keep the browser's multipart boundary: setting Content-Type here would drop it.
    if (opts.form === undefined && body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
    const payload = opts.form ?? (body === undefined ? undefined : JSON.stringify(body));

    const queryKeys = [...new Set(searchParams.keys())].filter((k) => k !== "_op");
    const started = now();
    const elapsed = () => Math.round(now() - started);
    const base = { method, path: route, op: operationOf(path), cid: correlationId, attempt, queryKeys };
    const serverRequestFields = typeof window === "undefined"
      ? { upstreamUrl: url ? `${url.origin}${route}` : undefined }
      : {};
    logger.debug("api", "api.request.start", base);

    /** One failed attempt: log it in the class it belongs to, and keep the call's own diagnostics on the problem. */
    const failed = (problem: ApiProblem, event: string, level: "info" | "warn" | "error", extra: Record<string, string | number | undefined> = {}) => {
      const durationMs = elapsed();
      logger[level]("api", event, { ...base, ...serverRequestFields, cid: problem.correlationId ?? correlationId, status: problem.status, code: problem.code, durationMs, ...extra });
      return new ApiError({ ...problem, method, path: route, durationMs });
    };

    let response: Response;
    try {
      response = await fetchImpl(requestUrl, { method, headers, body: payload, signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs), cache: "no-store" });
    } catch (e) {
      const timedOut = e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");
      if (timedOut && opts.signal?.aborted) throw new ApiError({ status: 0, code: "timeout", correlationId, method, path: route, durationMs: elapsed() }); // the caller gave up: not a diagnostic event
      if (!timedOut) warnUnreachable(requestUrl);
      throw failed({ status: 0, code: timedOut ? "timeout" : "network_error", correlationId }, timedOut ? "api.request.timeout" : "api.request.network_error", "warn", { timeoutMs: timedOut ? timeoutMs : undefined, origin: url?.origin });
    }
    const responseCid = response.headers.get("x-correlation-id");
    const echoed = isValidCorrelationId(responseCid) ? responseCid : correlationId;
    if (response.ok) {
      let result: T;
      if (opts.asBytes) {
        result = { bytes: await response.arrayBuffer(), contentType: response.headers.get("content-type") ?? "application/octet-stream" } as T;
      } else if (response.status === 204) {
        result = undefined as T;
      } else {
        try {
          result = (await response.json()) as T;
        } catch {
          throw failed({ status: response.status, code: "invalid_response", correlationId: echoed }, "api.response.unexpected_format", "error", { contentType: response.headers.get("content-type") ?? undefined });
        }
      }
      const durationMs = elapsed();
      if (typeof window === "undefined") logger.info("api", "api.server.request.completed", { ...base, ...serverRequestFields, cid: echoed, status: response.status, durationMs });
      if (durationMs >= SLOW_REQUEST_MS) logger.warn("api", "api.request.slow", { ...base, cid: echoed, status: response.status, durationMs });
      else logger.debug("api", "api.request.ok", { ...base, cid: echoed, status: response.status, durationMs });
      return result;
    }
    const problem = await parseProblem(response, echoed);
    if (typeof window === "undefined") logger.info("api", "api.server.request.completed", { ...base, ...serverRequestFields, cid: echoed, status: response.status, durationMs: elapsed(), code: problem.code });
    if (problem.status === 401) throw failed(problem, "api.auth.unauthenticated", "warn", { ...serverRequestFields });
    if (problem.status === 403) throw failed(problem, "api.auth.forbidden", "warn", { ...serverRequestFields });
    if (problem.status >= 500) throw failed(problem, "api.request.server_error", "error", { ...serverRequestFields });
    throw failed(problem, "api.request.rejected", problem.status === 429 ? "warn" : "info", { ...serverRequestFields });
  }

  return {
    get: <T>(path: string, query?: Query, o?: { signal?: AbortSignal }) => request<T>("GET", path, undefined, { query, signal: o?.signal }),
    post: <T>(path: string, body: unknown, o?: WriteOptions) => request<T>("POST", path, body, o),
    put: <T>(path: string, body: unknown, o?: WriteOptions) => request<T>("PUT", path, body, o),
    patch: <T>(path: string, body: unknown, o?: WriteOptions) => request<T>("PATCH", path, body, o),
    delete: <T = void>(path: string, o?: WriteOptions) => request<T>("DELETE", path, undefined, o),
    /** Multipart upload. The caller builds the FormData; this client does not set Content-Type. */
    postForm: <T>(path: string, form: FormData, o?: WriteOptions) => request<T>("POST", path, undefined, { ...o, form }),
    /** A private file streamed by the API (never a public URL). */
    readBytes: (path: string, o?: CallOptions & { method?: "GET" | "POST"; body?: unknown }) => request<BinaryBody>(o?.method ?? "GET", path, o?.body, { ...o, asBytes: true }),
  };
}

export async function parseProblem(response: Response, correlationId: string): Promise<ApiProblem> {
  const retryAfter = Number(response.headers.get("retry-after"));
  const base: ApiProblem = { status: response.status, code: `http_${response.status}`, correlationId, ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterSeconds: retryAfter } : {}) };
  try {
    const raw = (await response.json()) as Record<string, unknown>;
    return {
      ...base,
      code: typeof raw.code === "string" ? raw.code : base.code,
      title: typeof raw.title === "string" ? raw.title : undefined,
      detail: typeof raw.detail === "string" ? raw.detail : undefined,
      errors: Array.isArray(raw.errors) ? raw.errors.filter((e): e is { field: string; code: string; message?: string } => typeof e === "object" && e !== null && typeof (e as { field?: unknown }).field === "string" && typeof (e as { code?: unknown }).code === "string") : undefined,
    };
  } catch {
    return base;
  }
}
