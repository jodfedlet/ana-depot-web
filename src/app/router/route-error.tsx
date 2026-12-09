import { useEffect } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router";
import type { Locale } from "@/i18n/config";
import { localeStore } from "@/i18n/locale-store";
import { reportClientError } from "@/lib/observability/report";

/**
 * Last-resort boundary (a route module failed to load — e.g. a deployment replaced the chunk — or a screen threw while rendering). It cannot rely on the
 * dictionary having loaded, so the texts are static COPIES of existing dictionary entries (`errorPage.*`, `adminCommon.reload`, `catalog.home`), shown in the
 * visitor's language; keep them in step (route-error.test.ts). Privacy-safe report only; no technical detail is shown.
 */
export const ROUTE_ERROR_TEXT: Record<Locale, { notFoundTitle: string; notFoundText: string; title: string; text: string; reload: string; home: string }> = {
  fr: {
    notFoundTitle: "Page introuvable",
    notFoundText: "Le lien est peut-être obsolète ou le produit n'est plus proposé.",
    title: "Une erreur est survenue",
    text: "Nous n'avons pas pu afficher cette page.",
    reload: "Recharger",
    home: "Accueil",
  },
  ht: {
    notFoundTitle: "Nou pa jwenn paj sa a",
    notFoundText: "Lyen an ka gen tan peze oswa pwodwi a pa nan magazen an ankò.",
    title: "Gen yon erè ki fèt",
    text: "Nou pa t ka montre paj sa a.",
    reload: "Rechaje",
    home: "Paj dakèy",
  },
  en: {
    notFoundTitle: "Page not found",
    notFoundText: "The link may be out of date, or the product is no longer offered.",
    title: "Something went wrong",
    text: "We could not display this page.",
    reload: "Reload",
    home: "Home",
  },
};

export function RouteError() {
  const error = useRouteError();
  useEffect(() => { reportClientError(error); }, [error]);
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const locale = localeStore.getSnapshot().locale;
  const text = ROUTE_ERROR_TEXT[locale];
  return (
    <main id="main" lang={locale} className="container-page flex min-h-[60vh] flex-col items-center justify-center gap-4 py-16 text-center">
      <h1 className="text-h2">{notFound ? text.notFoundTitle : text.title}</h1>
      <p className="text-body text-ink-soft">{notFound ? text.notFoundText : text.text}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => window.location.reload()} className="text-label min-h-11 rounded-control bg-brand-700 px-5 font-semibold text-white">{text.reload}</button>
        <a href="/" className="text-label inline-flex min-h-11 items-center rounded-control border border-line-strong px-5 font-semibold">{text.home}</a>
      </div>
    </main>
  );
}
