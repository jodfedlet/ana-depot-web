import { serverApiBaseUrl } from "./base-url";
import { correlationIdFrom, CORRELATION_HEADER, isValidCorrelationId } from "@/lib/observability/correlation";
import { logger, routeOf } from "@/lib/observability/logger";

const REQUEST_HEADERS = ["accept", "authorization", "content-type", "idempotency-key", "if-match", "if-none-match", "range"];
const RESPONSE_HEADERS = ["accept-ranges", "cache-control", "content-disposition", "content-range", "content-type", "etag", "last-modified", "retry-after"];

const problemResponse = (status: number, code: string, correlationId: string): Response =>
  Response.json({ status, code, correlationId }, {
    status,
    headers: { "Cache-Control": "no-store", [CORRELATION_HEADER]: correlationId },
  });

async function problemCode(response: Response): Promise<string | undefined> {
  if (!response.headers.get("content-type")?.includes("json")) return undefined;
  try {
    const body: unknown = await response.clone().json();
    if (typeof body === "object" && body !== null && "code" in body && typeof body.code === "string") return body.code;
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Forwards browser `/api/v1/**` requests to the configured Spring Boot API. Only a fixed upstream is used, only
 * explicitly safe headers cross the boundary, and neither request nor response bodies are logged.
 */
export async function forwardApiRequest(request: Request, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const incoming = new URL(request.url);
  const cid = correlationIdFrom(request.headers.get(CORRELATION_HEADER));
  const path = routeOf(incoming.pathname);
  const method = request.method.toUpperCase();
  const origin = request.headers.get("origin");

  if (!incoming.pathname.startsWith("/api/v1/")) return problemResponse(404, "not_found", cid);
  if (origin && origin !== incoming.origin) return problemResponse(403, "forbidden", cid);

  const configuredBase = serverApiBaseUrl();
  if (!configuredBase) {
    logger.error("api", "api.proxy.configuration_missing", { method, path, cid, code: "api_not_configured" });
    return problemResponse(503, "api_not_configured", cid);
  }

  let upstreamOrigin: string;
  try {
    const base = new URL(configuredBase);
    if ((base.protocol !== "https:" && base.protocol !== "http:") || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
      throw new TypeError("invalid API base URL");
    }
    upstreamOrigin = base.origin;
  } catch {
    logger.error("api", "api.proxy.configuration_invalid", { method, path, cid, code: "api_not_configured" });
    return problemResponse(503, "api_not_configured", cid);
  }

  const upstreamUrl = new URL(`${incoming.pathname}${incoming.search}`, upstreamOrigin);
  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set(CORRELATION_HEADER, cid);

  const started = Date.now();
  const timeoutSignal = AbortSignal.timeout(10_000);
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
    const code = response.ok ? undefined : await problemCode(response);
    const fields = {
      method,
      path,
      upstreamUrl: `${upstreamOrigin}${path}`,
      cid: echoedCid,
      status: response.status,
      durationMs: Date.now() - started,
      code,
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
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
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
      cause: error instanceof Error ? error.name : "unknown",
    });
    return problemResponse(status, code, cid);
  }
}
