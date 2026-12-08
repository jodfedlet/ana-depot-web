import { useEffect } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router";
import { reportClientError } from "@/lib/observability/report";

/**
 * Last-resort boundary (a route module failed to load — e.g. a deployment replaced the chunk — or a screen threw while rendering). It cannot rely on the
 * dictionary having loaded, so the message is bilingual and static: the texts are COPIES of existing dictionary entries (`errorPage.*`, `adminCommon.reload`,
 * `catalog.home`), so no unreviewed wording is introduced; keep them in step (route-error.test.tsx). Privacy-safe report only; no technical detail is shown.
 */
export function RouteError() {
  const error = useRouteError();
  useEffect(() => { reportClientError(error); }, [error]);
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main id="main" className="container-page flex min-h-[60vh] flex-col items-center justify-center gap-4 py-16 text-center">
      <h1 className="text-h2">{notFound ? "Page introuvable · Nou pa jwenn paj sa a" : "Une erreur est survenue · Gen yon erè ki fèt"}</h1>
      <p className="text-body text-ink-soft">
        {notFound
          ? "Le lien est peut-être obsolète ou le produit n'est plus proposé. · Lyen an ka gen tan peze oswa pwodwi a pa nan magazen an ankò."
          : "Nous n'avons pas pu afficher cette page. · Nou pa t ka montre paj sa a."}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => window.location.reload()} className="text-label min-h-11 rounded-control bg-brand-700 px-5 font-semibold text-white">Recharger · Rechaje</button>
        <a href="/" className="text-label inline-flex min-h-11 items-center rounded-control border border-line-strong px-5 font-semibold">Accueil · Paj dakèy</a>
      </div>
    </main>
  );
}
