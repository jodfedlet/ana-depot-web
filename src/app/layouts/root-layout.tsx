import { useEffect, useRef, useState } from "react";
import { Outlet, ScrollRestoration, useLocation } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { PwaRuntime } from "@/features/pwa/pwa-runtime";
import { useLocaleSnapshot } from "@/i18n/locale-store";
import { I18nProvider, useT } from "@/i18n/provider";

/**
 * Every page: the interface in the current language. Only the STOREFRONT dictionary is loaded here. A language change re-renders this tree with the other
 * dictionary; nothing is remounted.
 */
export function RootLayout() {
  const { locale, messages } = useLocaleSnapshot();
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  if (!messages.storefront) return null; // the root loader fills it before the first render
  return (
    <I18nProvider locale={locale} messages={messages.storefront}>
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
