import { useEffect, useRef, useState } from "react";
import { type LoaderFunctionArgs, Outlet, ScrollRestoration, redirect, useLoaderData, useLocation } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { PwaRuntime } from "@/features/pwa/pwa-runtime";
import { type Locale, isLocale } from "@/i18n/config";
import { type StorefrontMessages, loadStorefrontMessages } from "@/i18n/dictionaries";
import { I18nProvider, useT } from "@/i18n/provider";
import { preferredLocale, withLocale } from "../router/locale";

/**
 * `/:locale` — every page lives under /fr or /ht. A path whose first segment is not a language is sent to the visitor's language (previously done by the server
 * proxy): `/products` -> `/fr/products`, legacy auth URLs mapped on the way. Only the STOREFRONT dictionary of the language is loaded here.
 */
export async function localeLoader({ params, request }: LoaderFunctionArgs): Promise<{ locale: Locale; messages: StorefrontMessages }> {
  const locale = params.locale;
  if (!isLocale(locale)) {
    const url = new URL(request.url);
    throw redirect(withLocale(preferredLocale(), url.pathname, url.search, typeof window !== "undefined" ? window.location.hash : ""));
  }
  return { locale, messages: await loadStorefrontMessages(locale) };
}

export function LocaleLayout() {
  const { locale, messages } = useLoaderData<typeof localeLoader>();
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  return (
    <I18nProvider locale={locale} messages={messages}>
      <SkipLink />
      <PwaRuntime />
      <ToastProvider>
        <Outlet />
      </ToastProvider>
      <RouteAnnouncer />
      <ScrollRestoration />
    </I18nProvider>
  );
}

function SkipLink() {
  const t = useT();
  return (
    <a href="#main" className="text-label fixed left-3 top-3 z-[80] -translate-y-24 rounded-control bg-brand-700 px-4 py-2.5 font-semibold text-white focus:translate-y-0">
      {t("common.skipToContent")}
    </a>
  );
}

/**
 * Client-side navigation does not reload the page, so screen readers would not hear that the page changed: announce the new title (what the
 * framework router used to do) after each navigation, once the page has set it.
 */
function RouteAnnouncer() {
  const { pathname } = useLocation();
  const [message, setMessage] = useState("");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const timer = window.setTimeout(() => setMessage(document.title), 150);
    return () => window.clearTimeout(timer);
  }, [pathname]);
  return <p aria-live="assertive" aria-atomic="true" className="sr-only" data-testid="route-announcer">{message}</p>;
}
