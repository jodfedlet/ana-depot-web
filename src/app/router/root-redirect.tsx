import { redirect } from "react-router";
import { preferredLocale, withLocale } from "./locale";

/** `/` (and the manifest's start_url): send the visitor to their language. Same order as before: saved choice, browser languages, default. */
export function rootRedirectLoader({ request }: { request: Request }) {
  const url = new URL(request.url);
  return redirect(withLocale(preferredLocale(), "/", url.search, typeof window !== "undefined" ? window.location.hash : ""));
}
