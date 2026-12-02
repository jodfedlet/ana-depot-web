import { serverApiBaseUrl } from "./base-url";
import { correlationIdFrom, CORRELATION_HEADER, isValidCorrelationId } from "@/lib/observability/correlation";
import { logger, routeOf } from "@/lib/observability/logger";

const REQUEST_HEADERS = ["accept", "authorization", "content-type", "idempotency-key", "if-match", "if-none-match", "range"];
const RESPONSE_HEADERS = ["accept-ranges", "cache-control", "content-disposition", "content-range", "content-type", "etag", "last-modified", "retry-after"];
const SAFE_ERROR_CODES = new Set([
  "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT", "ECONNABORTED",
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_SOCKET", "ERR_TLS_CERT_ALTNAME_INVALID",
]);
const ERROR_CODE = /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/;
const ERROR_FIELD = /^[A-Za-z][A-Za-z0-9_.[\]-]{0,79}$/;

const problemResponse = (status: number, code: string, correlationId: string): Response =>
  Response.json({ status, code, correlationId }, {
    status,
    headers: { "Cache-Control": "no-store", [CORRELATION_HEADER]: correlationId },
  });

function safeCode(value: unknown): string | undefined {
  return typeof value === "string" && ERROR_CODE.test(value) ? value : undefined;
}

async function safeProblem(response: Response): Promise<{ code: string; errors?: { field: string; code: string }[] }> {
  const fallback = `http_${response.status}`;
  if (!response.headers.get("content-type")?.includes("json")) return { code: fallback };
  try {
    const body: unknown = await response.clone().json();
    if (typeof body !== "object" || body === null) return { code: fallback };
    const record = body as Record<string, unknown>;
    const code = safeCode(record.code) ?? fallback;
    const errors = Array.isArray(record.errors)
      ? record.errors.flatMap((item) => {
        if (typeof item !== "object" || item === null) return [];
        const error = item as Record<string, unknown>;
        const code = safeCode(error.code);
        return typeof error.field === "string" && ERROR_FIELD.test(error.field) && code
          ? [{ field: error.field, code }]
          : [];
      }).slice(0, 20)
      : [];
    return { code, ...(errors.length ? { errors } : {}) };
  } catch {
    return { code: fallback };
  }
}

function configurationFailure(method: string, path: string, cid: string, cause: "missing_base_url" | "invalid_base_url"): Response {
  logger.error("api", cause === "missing_base_url" ? "api.proxy.configuration_missing" : "api.proxy.configuration_invalid", {
    method, path, upstreamUrl: null, cid, status: 503, durationMs: 0, code: "api_not_configured", cause,
  });
  return problemResponse(503, "api_not_configured", cid);
}

function sanitizedTransportCause(error: unknown): string {
  let current = error;
  for (let depth = 0; depth < 4 && typeof current === "object" && current !== null; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && SAFE_ERROR_CODES.has(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  if (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")) return error.name;
  if (error instanceof Error && (error.name === "TypeError" || error.name === "Error")) return error.name;
  return "unknown";
}

/**
 * Forwards browser `/api/v1/**` requests to the configured Spring Boot API. Only a fixed upstream is used, only
 * explicitly safe headers cross the boundary, and neither request nor response bodies are logged or exposed on errors.
 */
export async function forwardApiRequest(request: Request, fetchImpl: typeof fetch = fetch, options: { timeoutMs?: number } = {}): Promise<Response> {
  const incoming = new URL(request.url);
  const cid = correlationIdFrom(request.headers.get(CORRELATION_HEADER));
  const path = routeOf(incoming.pathname);
  const method = request.method.toUpperCase();
  const origin = request.headers.get("origin");

  if (!incoming.pathname.startsWith("/api/v1/")) return problemResponse(404, "not_found", cid);
  if (origin && origin !== incoming.origin) return problemResponse(403, "forbidden", cid);

  const configuredBase = serverApiBaseUrl();
  if (!configuredBase) {
    return configurationFailure(method, path, cid, "missing_base_url");
  }

  let base: URL;
  try {
    base = new URL(configuredBase);
  } catch {
    return configurationFailure(method, path, cid, "invalid_base_url");
  }
  if ((base.protocol !== "https:" && base.protocol !== "http:") || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
    return configurationFailure(method, path, cid, "invalid_base_url");
  }
  const upstreamOrigin = base.origin;

  const upstreamUrl = new URL(`${incoming.pathname}${incoming.search}`, upstreamOrigin);
  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set(CORRELATION_HEADER, cid);

  const started = Date.now();
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 10_000);
  try {
    const response = await fetchImpl(upstreamUrl, {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : request.body,
      ...(method === "GET" || method === "HEAD" ? {} : { duplex: "half" as const }),
      signal: AbortSignal.any([request.signal, timeoutSignal]),
      cache: "no-store",
    });
    const upstreamCid = response.headers.get(CORRELATION_HEADER);
    const echoedCid = isValidCorrelationId(upstreamCid) ? upstreamCid : cid;
    const problem = response.status >= 400 ? await safeProblem(response) : undefined;
    const fields = {
      method,
      path,
      upstreamUrl: `${upstreamOrigin}${path}`,
      cid: echoedCid,
      status: response.status,
      durationMs: Date.now() - started,
      code: problem?.code,
    };
    if (response.status >= 500) logger.error("api", "api.server.proxy.server_error", fields);
    else if (response.status >= 400) logger.warn("api", "api.server.proxy.response_error", fields);
    else logger.info("api", "api.server.proxy.completed", fields);

    const responseHeaders = new Headers();
    for (const name of RESPONSE_HEADERS) {
      const value = response.headers.get(name);
      if (value !== null) responseHeaders.set(name, value);
    }
    responseHeaders.set(CORRELATION_HEADER, echoedCid);
    if (problem) {
      responseHeaders.set("Cache-Control", "no-store");
      responseHeaders.set("Content-Type", "application/problem+json");
      return Response.json(
        { status: response.status, ...problem, correlationId: echoedCid },
        { status: response.status, headers: responseHeaders },
      );
    }
    return new Response(response.body, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch (error) {
    if (request.signal.aborted) throw error;
    const timedOut = timeoutSignal.aborted || (error instanceof DOMException && error.name === "TimeoutError");
    const code = timedOut ? "timeout" : "network_error";
    const status = timedOut ? 504 : 502;
    logger.error("api", "api.server.proxy.upstream_unreachable", {
      method,
      path,
      upstreamUrl: `${upstreamOrigin}${path}`,
      cid,
      status,
      durationMs: Date.now() - started,
      code,
      cause: timedOut ? "TimeoutError" : sanitizedTransportCause(error),
    });
    return problemResponse(status, code, cid);
  }
}
