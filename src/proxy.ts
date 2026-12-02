import { type NextRequest, NextResponse } from "next/server";
import { LOCALE_COOKIE, isLocale, locales, negotiateLocale } from "./i18n/config";
import { refreshAuthSession } from "./lib/auth/proxy-session";
import { buildCsp, embedFrameAncestors } from "./lib/security/csp";
import { CORRELATION_HEADER, correlationIdFrom } from "./lib/observability/correlation";

/**
 * Jobs (none of them authorization):
 * 1. Locale routing. Every page lives under /fr or /ht. A request without a locale prefix is redirected using, in
 *    order: the saved language cookie, the browser's Accept-Language (as a suggestion), then the default language.
 * 2. Session freshness. For visitors who have a Supabase auth cookie, verify/refresh it before the browser continues.
 *    Client-side route gates control protected UI; Spring Boot authorizes every API call.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasLocale = locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (hasLocale) {
    // One id per page request is returned for page diagnostics. Each browser API operation has its own id, also echoed in API logs.
    const correlationId = correlationIdFrom(request.headers.get(CORRELATION_HEADER));
    request.headers.set(CORRELATION_HEADER, correlationId);
    const response = await refreshAuthSession(request);
    response.headers.set(CORRELATION_HEADER, correlationId);
    if (/^\/(fr|ht)\/embed(\/|$)/.test(pathname)) applyEmbedFraming(response);
    else response.headers.set("X-Frame-Options", "DENY");
    return response;
  }

  const saved = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : negotiateLocale(request.headers.get("accept-language"));
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

/** Embed routes may be framed by `'self'` and by `EMBED_ALLOWED_ORIGINS`. Every other page stays unframeable. */
function applyEmbedFraming(response: NextResponse) {
  const ancestors = embedFrameAncestors(process.env.EMBED_ALLOWED_ORIGINS);
  const csp = buildCsp({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    apiUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
    assetOrigins: process.env.NEXT_PUBLIC_ASSET_ORIGINS,
    development: process.env.NODE_ENV === "development",
    httpsOnly: /^(1|true|yes)$/i.test(process.env.SECURITY_HTTPS_ONLY?.trim() ?? ""),
    frameAncestors: ancestors,
  });
  const name = /^(1|true|yes)$/i.test(process.env.SECURITY_CSP_REPORT_ONLY?.trim() ?? "") ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
  response.headers.set(name, csp);
  response.headers.delete("X-Frame-Options");
  response.headers.delete("x-frame-options");
}

export const config = {
  // Skip Next internals, API routes and any file with an extension (images, fonts, favicon…)
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
